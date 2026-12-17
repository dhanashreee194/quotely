import { readFileSync, writeFileSync } from 'fs'
import { basename } from 'path'
import { BrowserWindow, dialog } from 'electron'
import { asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { QUOTATION_STATUSES, type QuotationStatus } from '../../shared/quotation'
import {
  buildPortableFile,
  parsePortableQuotations,
  type PortableQuotation
} from '../../shared/quotationPortable'
import type { QuotationImportResult, QuotationImportRowResult } from '../../shared/dataManagement'
import type { QuotationChargeInput, QuotationCustomValueInput, QuotationItemInput } from '../../shared/types'
import { getDatabase } from '../db'
import {
  customFieldDefinitions,
  customers,
  products,
  quotationCharges,
  quotationCustomValues,
  quotationItems,
  quotations,
  quotationTemplates
} from '../db/schema'
import { recordAudit } from './audit'
import { insertImportedQuotation } from './quotations'

function normalizeStatus(raw: string | undefined): QuotationStatus {
  if (raw && (QUOTATION_STATUSES as readonly string[]).includes(raw)) {
    return raw as QuotationStatus
  }
  return 'Draft'
}

function findOrCreateCustomer(name: string, details: PortableQuotation['customer']): number {
  const db = getDatabase()
  const trimmed = name.trim()
  const existing = db
    .select({ id: customers.id })
    .from(customers)
    .where(sql`lower(trim(${customers.name})) = ${trimmed.toLowerCase()}`)
    .get()
  if (existing) return existing.id

  const timestamp = new Date().toISOString()
  const result = db
    .insert(customers)
    .values({
      name: trimmed,
      companyName: details.companyName?.trim() || null,
      contactPerson: details.contactPerson?.trim() || null,
      phone: details.phone?.trim() || null,
      email: details.email?.trim() || null,
      address: details.address?.trim() || null,
      billingAddress: details.billingAddress?.trim() || null,
      shippingAddress: null,
      taxNumber: null,
      createdAt: timestamp,
      updatedAt: timestamp
    })
    .run()
  return Number(result.lastInsertRowid)
}

function resolveTemplateId(templateName: string | null | undefined): number {
  const db = getDatabase()
  const all = db.select().from(quotationTemplates).all()
  if (all.length === 0) throw new Error('No quotation template is available to import into.')
  const wanted = templateName?.trim().toLowerCase()
  if (wanted) {
    const named = all.find((row) => row.name.trim().toLowerCase() === wanted)
    if (named) return named.id
  }
  return all.find((row) => row.isDefault)?.id ?? all[0].id
}

function mapCustomValues(
  templateId: number,
  values: PortableQuotation['customValues']
): QuotationCustomValueInput[] {
  if (!values?.length) return []
  const db = getDatabase()
  const definitions = db
    .select()
    .from(customFieldDefinitions)
    .where(eq(customFieldDefinitions.templateId, templateId))
    .all()
  const byKey = new Map(definitions.map((row) => [row.fieldKey, row.id]))
  const mapped: QuotationCustomValueInput[] = []
  for (const value of values) {
    const id = byKey.get(value.fieldKey)
    if (!id) continue
    mapped.push({ fieldDefinitionId: id, value: value.value ?? '' })
  }
  return mapped
}

function mapItems(quote: PortableQuotation): QuotationItemInput[] {
  const db = getDatabase()
  return quote.items.map((item) => {
    const values = { ...(item.columnValues ?? {}) }
    const description = String(values.description ?? '').trim()
    const itemCode = item.itemCode?.trim()
    const matched = itemCode
      ? db.select().from(products).where(eq(products.itemCode, itemCode)).get()
      : description
        ? db
            .select()
            .from(products)
            .where(sql`lower(trim(${products.name})) = ${description.toLowerCase()}`)
            .get()
        : undefined
    if (matched) {
      if (!values.image && matched.imagePath) values.image = matched.imagePath
      if (!values.itemCode && matched.itemCode) values.itemCode = matched.itemCode
      if (!values.unit && matched.unit) values.unit = matched.unit
    }
    return {
      productId: matched?.id ?? null,
      qty: item.qty,
      rate: item.rate,
      discount: item.discount ?? 0,
      discountType: item.discountType ?? 'fixed',
      taxPercent: item.taxPercent ?? 0,
      columnValues: values
    }
  })
}

function mapCharges(quote: PortableQuotation): QuotationChargeInput[] {
  return (quote.charges ?? [])
    .filter((charge) => charge.name.trim())
    .map((charge) => ({
      name: charge.name,
      type: charge.type === 'percentage' ? 'percentage' : 'fixed',
      value: charge.value,
      appliesToSubtotal: charge.appliesToSubtotal ?? true
    }))
}

async function importPortable(quote: PortableQuotation): Promise<QuotationImportRowResult> {
  const templateId = resolveTemplateId(quote.templateName)
  const customerId = findOrCreateCustomer(quote.customer.name, quote.customer)
  const inserted = await insertImportedQuotation(
    {
      date: quote.date,
      customerId,
      templateId,
      status: normalizeStatus(quote.status),
      currency: quote.currency || 'INR',
      discountTotal: quote.discountTotal ?? 0,
      notesInternal: quote.notesInternal,
      notesCustomer: quote.notesCustomer,
      customValues: mapCustomValues(templateId, quote.customValues),
      items: mapItems(quote),
      charges: mapCharges(quote)
    },
    {
      preferredNumber: quote.quotationNumber,
      revisionNumber: quote.revisionNumber ?? 0,
      status: normalizeStatus(quote.status)
    }
  )
  recordAudit({
    action: 'import',
    entityType: 'quotation',
    entityId: `${quote.quotationNumber}->${inserted.quotationNumber}`
  })
  return {
    sourceNumber: quote.quotationNumber,
    quotationNumber: inserted.quotationNumber,
    quotationId: inserted.id,
    keptOriginalNumber: inserted.keptOriginalNumber
  }
}

export async function importQuotationsFromFiles(): Promise<QuotationImportResult | null> {
  const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const options: Electron.OpenDialogOptions = {
    title: 'Import quotations',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Quotely exports', extensions: ['csv', 'json'] },
      { name: 'CSV', extensions: ['csv'] },
      { name: 'JSON', extensions: ['json'] }
    ]
  }
  const picked = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  if (picked.canceled || picked.filePaths.length === 0) return null

  const imported: QuotationImportRowResult[] = []
  const skipped: string[] = []
  const warnings: string[] = []
  const seen = new Set<string>()

  for (const filePath of picked.filePaths) {
    const name = basename(filePath)
    let text = ''
    try {
      text = readFileSync(filePath, 'utf8')
    } catch {
      skipped.push(`${name}: could not read file`)
      continue
    }
    const parsed = parsePortableQuotations(name, text)
    warnings.push(...parsed.warnings.map((warning) => `${name}: ${warning}`))
    if (parsed.quotations.length === 0) {
      skipped.push(`${name}: no quotations found`)
      continue
    }
    for (const quote of parsed.quotations) {
      if (seen.has(quote.quotationNumber)) continue
      seen.add(quote.quotationNumber)
      try {
        imported.push(await importPortable(quote))
      } catch (error) {
        skipped.push(
          `${quote.quotationNumber}: ${error instanceof Error ? error.message : 'import failed'}`
        )
      }
    }
  }

  return { imported, skipped, warnings }
}

function parseColumnValues(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function loadPortableQuotations(quotationId?: number): PortableQuotation[] {
  const db = getDatabase()
  const quoteRows = quotationId
    ? db
        .select({ quotation: quotations, customer: customers, templateName: quotationTemplates.name })
        .from(quotations)
        .leftJoin(customers, eq(quotations.customerId, customers.id))
        .leftJoin(quotationTemplates, eq(quotations.templateId, quotationTemplates.id))
        .where(eq(quotations.id, quotationId))
        .all()
    : db
        .select({ quotation: quotations, customer: customers, templateName: quotationTemplates.name })
        .from(quotations)
        .leftJoin(customers, eq(quotations.customerId, customers.id))
        .leftJoin(quotationTemplates, eq(quotations.templateId, quotationTemplates.id))
        .where(isNull(quotations.deletedAt))
        .orderBy(asc(quotations.quotationNumber))
        .all()

  if (quoteRows.length === 0) return []
  const ids = quoteRows.map((row) => row.quotation.id)
  const items = db
    .select()
    .from(quotationItems)
    .where(inArray(quotationItems.quotationId, ids))
    .orderBy(asc(quotationItems.quotationId), asc(quotationItems.displayOrder))
    .all()
  const charges = db
    .select()
    .from(quotationCharges)
    .where(inArray(quotationCharges.quotationId, ids))
    .all()
  const customRows = db
    .select({
      quotationId: quotationCustomValues.quotationId,
      fieldKey: customFieldDefinitions.fieldKey,
      value: quotationCustomValues.value
    })
    .from(quotationCustomValues)
    .innerJoin(
      customFieldDefinitions,
      eq(quotationCustomValues.fieldDefinitionId, customFieldDefinitions.id)
    )
    .where(inArray(quotationCustomValues.quotationId, ids))
    .all()

  return quoteRows.map((row) => ({
    quotationNumber: row.quotation.quotationNumber,
    revisionNumber: row.quotation.revisionNumber,
    date: row.quotation.date,
    status: row.quotation.status,
    currency: row.quotation.currency,
    discountTotal: row.quotation.discountTotal,
    notesInternal: row.quotation.notesInternal,
    notesCustomer: row.quotation.notesCustomer,
    customer: {
      name: row.customer?.name ?? 'Imported customer',
      companyName: row.customer?.companyName,
      contactPerson: row.customer?.contactPerson,
      phone: row.customer?.phone,
      email: row.customer?.email,
      address: row.customer?.address,
      billingAddress: row.customer?.billingAddress
    },
    templateName: row.templateName,
    customValues: customRows
      .filter((value) => value.quotationId === row.quotation.id)
      .map((value) => ({ fieldKey: value.fieldKey, value: value.value })),
    items: items
      .filter((item) => item.quotationId === row.quotation.id)
      .map((item) => ({
        itemCode:
          typeof parseColumnValues(item.columnValues).itemCode === 'string'
            ? String(parseColumnValues(item.columnValues).itemCode)
            : null,
        qty: item.qty,
        rate: item.rate,
        discount: item.discount,
        discountType: item.discountType,
        taxPercent: item.taxPercent,
        columnValues: parseColumnValues(item.columnValues)
      })),
    charges: charges
      .filter((charge) => charge.quotationId === row.quotation.id)
      .map((charge) => ({
        name: charge.name,
        type: charge.type,
        value: charge.value,
        appliesToSubtotal: charge.appliesToSubtotal
      }))
  }))
}

export async function exportQuotationsFile(quotationId?: number): Promise<string | null> {
  const portable = loadPortableQuotations(quotationId)
  if (portable.length === 0) throw new Error('No quotations to export')

  const defaultPath =
    quotationId && portable.length === 1
      ? `Quotation_${portable[0].quotationNumber}.json`
      : `Quotely_quotations_${new Date().toISOString().slice(0, 10)}.json`

  const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const options: Electron.SaveDialogOptions = {
    title: quotationId ? 'Export quotation file' : 'Export quotations file',
    defaultPath,
    filters: [{ name: 'Quotely quotation', extensions: ['json'] }]
  }
  const save = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options)
  if (save.canceled || !save.filePath) return null

  writeFileSync(save.filePath, `${JSON.stringify(buildPortableFile(portable), null, 2)}\n`, 'utf8')
  return save.filePath
}
