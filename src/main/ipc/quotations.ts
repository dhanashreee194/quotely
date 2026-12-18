import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, like, lte, sql, type SQL } from 'drizzle-orm'
import { calculateQuotationTotals } from '../../shared/calc'
import type { QuotationListFilters } from '../../shared/dataManagement'
import { isReservedQuotationFieldKey } from '../../shared/metadata'
import type { QuotationStatus } from '../../shared/quotation'
import type {
  QuotationBundle,
  QuotationChargeInput,
  QuotationCustomValueInput,
  QuotationInput,
  QuotationItemInput,
  QuotationListItem
} from '../../shared/types'
import { getDatabase } from '../db'
import {
  customFieldDefinitions,
  customers,
  quotationCharges,
  quotationCustomValues,
  quotationItems,
  quotationTemplates,
  quotations
} from '../db/schema'
import { recordAudit } from './audit'
import { allocateUserQuotationNumber, currentSessionUser } from './auth'
import { allocateQuotationNumber } from './numbering'

function now(): string {
  return new Date().toISOString()
}

function assertQuotationId(id: number): void {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid quotation')
  }
}

const SALES_PERSON_FIELD_KEYS = [
  'salesExecutive',
  'salesPerson',
  'salesperson',
  'sales_executive',
  'designerName',
  'designer',
  'designPerson',
  'design_person'
] as const

type SalesRepFields = {
  salesExecutive: string | null
  designerName: string | null
}

function emptySalesName(value: string | null | undefined): boolean {
  const trimmed = value?.trim() ?? ''
  return !trimmed || trimmed === '—'
}

function likeContainsPattern(query: string): string {
  return `%${query.toLowerCase().replace(/[%_]/g, '')}%`
}

export function loadSalesRepFields(quotationIds: number[]): Map<number, SalesRepFields> {
  const byId = new Map<number, SalesRepFields>()
  if (quotationIds.length === 0) return byId

  const db = getDatabase()
  const rows = db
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
    .where(
      and(
        inArray(quotationCustomValues.quotationId, quotationIds),
        inArray(customFieldDefinitions.fieldKey, [...SALES_PERSON_FIELD_KEYS])
      )
    )
    .all()

  for (const id of quotationIds) {
    byId.set(id, { salesExecutive: null, designerName: null })
  }
  for (const row of rows) {
    const current = byId.get(row.quotationId) ?? { salesExecutive: null, designerName: null }
    const value = row.value?.trim() || null
    const key = row.fieldKey.replace(/[\s_-]/g, '').toLowerCase()
    if (key === 'salesexecutive' || key === 'salesperson' || key === 'sales') {
      current.salesExecutive = value
    }
    if (key === 'designername' || key === 'designer' || key === 'designperson') {
      current.designerName = value
    }
    byId.set(row.quotationId, current)
  }
  return byId
}

export async function listSalesPersons(): Promise<string[]> {
  const db = getDatabase()
  const rows = db
    .select({ value: quotationCustomValues.value })
    .from(quotationCustomValues)
    .innerJoin(
      customFieldDefinitions,
      eq(quotationCustomValues.fieldDefinitionId, customFieldDefinitions.id)
    )
    .innerJoin(quotations, eq(quotationCustomValues.quotationId, quotations.id))
    .where(
      and(
        inArray(customFieldDefinitions.fieldKey, [...SALES_PERSON_FIELD_KEYS]),
        isNull(quotations.deletedAt)
      )
    )
    .all()

  const unique = new Map<string, string>()
  for (const row of rows) {
    if (emptySalesName(row.value)) continue
    const trimmed = row.value!.trim()
    const key = trimmed.toLowerCase()
    if (!unique.has(key)) unique.set(key, trimmed)
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

function emptyToNull(value?: string | null): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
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

function assertCustomValues(values: QuotationCustomValueInput[]): void {
  const db = getDatabase()
  for (const value of values) {
    const definition = db
      .select()
      .from(customFieldDefinitions)
      .where(eq(customFieldDefinitions.id, value.fieldDefinitionId))
      .get()
    if (!definition) {
      throw new Error(`Unknown custom field definition: ${value.fieldDefinitionId}`)
    }
    if (isReservedQuotationFieldKey(definition.fieldKey)) {
      throw new Error(
        `Cannot store reserved field "${definition.fieldKey}" as a custom value`
      )
    }
  }
}

function computeTotals(items: QuotationItemInput[], charges: QuotationChargeInput[], discountTotal = 0) {
  return calculateQuotationTotals(
    items.map((item) => ({
      qty: item.qty,
      rate: item.rate,
      discount: item.discount ?? 0,
      discountType: item.discountType ?? 'fixed'
    })),
    charges.map((charge) => ({
      type: charge.type,
      value: charge.value,
      appliesToSubtotal: charge.appliesToSubtotal ?? true
    })),
    discountTotal
  )
}

function loadBundle(id: number): QuotationBundle | null {
  const db = getDatabase()
  const row = db
    .select({
      quotation: quotations,
      customerName: customers.name,
      templateName: quotationTemplates.name
    })
    .from(quotations)
    .leftJoin(customers, eq(quotations.customerId, customers.id))
    .leftJoin(quotationTemplates, eq(quotations.templateId, quotationTemplates.id))
    .where(eq(quotations.id, id))
    .get()

  if (!row) return null

  const customValues = db
    .select()
    .from(quotationCustomValues)
    .where(eq(quotationCustomValues.quotationId, id))
    .all()

  const items = db
    .select()
    .from(quotationItems)
    .where(eq(quotationItems.quotationId, id))
    .orderBy(asc(quotationItems.displayOrder))
    .all()
    .map((item) => ({
      ...item,
      columnValues: parseColumnValues(item.columnValues)
    }))

  const charges = db
    .select()
    .from(quotationCharges)
    .where(eq(quotationCharges.quotationId, id))
    .all()

  return {
    ...row.quotation,
    customerName: row.customerName,
    templateName: row.templateName,
    customValues,
    items,
    charges
  }
}

function replaceChildren(
  quotationId: number,
  customValues: QuotationCustomValueInput[],
  items: QuotationItemInput[],
  charges: QuotationChargeInput[],
  totals: ReturnType<typeof computeTotals>
): void {
  const db = getDatabase()

  db.delete(quotationCustomValues).where(eq(quotationCustomValues.quotationId, quotationId)).run()
  db.delete(quotationItems).where(eq(quotationItems.quotationId, quotationId)).run()
  db.delete(quotationCharges).where(eq(quotationCharges.quotationId, quotationId)).run()

  for (const value of customValues) {
    db.insert(quotationCustomValues)
      .values({
        quotationId,
        fieldDefinitionId: value.fieldDefinitionId,
        value: value.value
      })
      .run()
  }

  items.forEach((item, index) => {
    db.insert(quotationItems)
      .values({
        quotationId,
        displayOrder: index,
        productId: item.productId ?? null,
        qty: item.qty,
        rate: item.rate,
        discount: item.discount ?? 0,
        discountType: item.discountType ?? 'fixed',
        taxPercent: item.taxPercent ?? 0,
        amount: totals.lines[index]?.amount ?? 0,
        columnValues: JSON.stringify(item.columnValues ?? {})
      })
      .run()
  })

  charges.forEach((charge, index) => {
    db.insert(quotationCharges)
      .values({
        quotationId,
        name: charge.name.trim(),
        type: charge.type,
        value: charge.value,
        appliesToSubtotal: charge.appliesToSubtotal ?? true,
        amount: totals.charges[index]?.amount ?? 0
      })
      .run()
  })
}

async function insertQuotationWithNumber(
  data: QuotationInput,
  extras: {
    status: QuotationStatus
    parentQuotationId?: number | null
    revisionNumber?: number
    createdBy?: string | null
  }
): Promise<number> {
  const db = getDatabase()
  const customValues = data.customValues ?? []
  const items = data.items ?? []
  const charges = data.charges ?? []
  assertCustomValues(customValues)

  const totals = computeTotals(items, charges, data.discountTotal ?? 0)
  const timestamp = now()

  const sessionUser = currentSessionUser()

  for (let attempt = 0; attempt < 8; attempt += 1) {
    // Logged-in users get their own series (SKA0001, …); fall back to global numbering.
    const quotationNumber = allocateUserQuotationNumber() ?? (await allocateQuotationNumber())
    try {
      const result = db
        .insert(quotations)
        .values({
          quotationNumber,
          date: data.date,
          customerId: data.customerId,
          templateId: data.templateId,
          status: extras.status,
          currency: data.currency ?? 'INR',
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          grandTotal: totals.grandTotal,
          notesInternal: emptyToNull(data.notesInternal),
          notesCustomer: emptyToNull(data.notesCustomer),
          parentQuotationId: extras.parentQuotationId ?? null,
          revisionNumber: extras.revisionNumber ?? 0,
          createdBy: extras.createdBy ?? sessionUser?.displayName ?? null,
          createdAt: timestamp,
          updatedAt: timestamp
        })
        .run()

      const quotationId = Number(result.lastInsertRowid)
      replaceChildren(quotationId, customValues, items, charges, totals)
      return quotationId
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/UNIQUE|unique/i.test(message) || attempt === 7) {
        throw error
      }
    }
  }

  throw new Error('Failed to allocate a unique quotation number')
}

export async function insertImportedQuotation(
  data: QuotationInput,
  extras: {
    preferredNumber: string
    revisionNumber?: number
    status?: QuotationStatus
  }
): Promise<{ id: number; quotationNumber: string; keptOriginalNumber: boolean }> {
  const preferred = extras.preferredNumber.trim()
  if (!preferred) {
    const id = await insertQuotationWithNumber(data, {
      status: extras.status ?? data.status ?? 'Draft',
      revisionNumber: extras.revisionNumber ?? 0
    })
    const bundle = loadBundle(id)
    if (!bundle) throw new Error('Failed to import quotation')
    return { id, quotationNumber: bundle.quotationNumber, keptOriginalNumber: false }
  }

  const db = getDatabase()
  const taken = db
    .select({ id: quotations.id })
    .from(quotations)
    .where(eq(quotations.quotationNumber, preferred))
    .get()

  if (!taken) {
    const customValues = data.customValues ?? []
    const items = data.items ?? []
    const charges = data.charges ?? []
    assertCustomValues(customValues)
    const totals = computeTotals(items, charges, data.discountTotal ?? 0)
    const timestamp = now()
    const sessionUser = currentSessionUser()
    const result = db
      .insert(quotations)
      .values({
        quotationNumber: preferred,
        date: data.date,
        customerId: data.customerId,
        templateId: data.templateId,
        status: extras.status ?? data.status ?? 'Draft',
        currency: data.currency ?? 'INR',
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        grandTotal: totals.grandTotal,
        notesInternal: emptyToNull(data.notesInternal),
        notesCustomer: emptyToNull(data.notesCustomer),
        parentQuotationId: null,
        revisionNumber: extras.revisionNumber ?? 0,
        createdBy: sessionUser?.displayName ?? null,
        createdAt: timestamp,
        updatedAt: timestamp
      })
      .run()
    const id = Number(result.lastInsertRowid)
    replaceChildren(id, customValues, items, charges, totals)
    return { id, quotationNumber: preferred, keptOriginalNumber: true }
  }

  const id = await insertQuotationWithNumber(data, {
    status: extras.status ?? data.status ?? 'Draft',
    revisionNumber: extras.revisionNumber ?? 0
  })
  const bundle = loadBundle(id)
  if (!bundle) throw new Error('Failed to import quotation')
  return { id, quotationNumber: bundle.quotationNumber, keptOriginalNumber: false }
}

export async function listQuotations(
  filters: QuotationListFilters | string = {}
): Promise<QuotationListItem[]> {
  const db = getDatabase()
  // Backward-compatible: older callers may pass a search string.
  const normalized: QuotationListFilters =
    typeof filters === 'string' ? { search: filters } : (filters ?? {})

  const conditions: SQL[] = []
  const numberQuery = normalized.search?.trim()
  if (numberQuery) {
    conditions.push(like(quotations.quotationNumber, `%${numberQuery}%`))
  }
  if (normalized.customerId != null && Number.isFinite(normalized.customerId)) {
    conditions.push(eq(quotations.customerId, normalized.customerId))
  }
  if (normalized.status) {
    conditions.push(eq(quotations.status, normalized.status))
  }
  if (normalized.dateFrom?.trim()) {
    conditions.push(gte(quotations.date, normalized.dateFrom.trim()))
  }
  if (normalized.dateTo?.trim()) {
    conditions.push(lte(quotations.date, normalized.dateTo.trim()))
  }
  if (normalized.amountMin != null && Number.isFinite(normalized.amountMin)) {
    conditions.push(gte(quotations.grandTotal, normalized.amountMin))
  }
  if (normalized.amountMax != null && Number.isFinite(normalized.amountMax)) {
    conditions.push(lte(quotations.grandTotal, normalized.amountMax))
  }
  const salesPersonQuery = normalized.salesPerson?.trim()
  if (salesPersonQuery) {
    const pattern = likeContainsPattern(salesPersonQuery)
    conditions.push(
      sql`exists (
        select 1
        from quotation_custom_value cv
        inner join custom_field_definition def on def.id = cv.field_definition_id
        where cv.quotation_id = ${quotations.id}
          and def.field_key in ('salesExecutive', 'designerName')
          and lower(trim(coalesce(cv.value, ''))) like ${pattern}
          and trim(coalesce(cv.value, '')) != ''
          and trim(cv.value) != '—'
      )`
    )
  }
  conditions.push(normalized.bin ? isNotNull(quotations.deletedAt) : isNull(quotations.deletedAt))

  const base = db
    .select({
      quotation: quotations,
      customerName: customers.name,
      templateName: quotationTemplates.name
    })
    .from(quotations)
    .leftJoin(customers, eq(quotations.customerId, customers.id))
    .leftJoin(quotationTemplates, eq(quotations.templateId, quotationTemplates.id))

  const rows =
    conditions.length > 0
      ? base.where(and(...conditions)).orderBy(desc(quotations.updatedAt)).all()
      : base.orderBy(desc(quotations.updatedAt)).all()

  const salesByQuote = loadSalesRepFields(rows.map((row) => row.quotation.id))
  return rows.map((row) => {
    const sales = salesByQuote.get(row.quotation.id)
    return {
      ...row.quotation,
      customerName: row.customerName,
      templateName: row.templateName,
      salesExecutive: sales?.salesExecutive ?? null,
      designerName: sales?.designerName ?? null
    }
  })
}

export async function getQuotation(id: number): Promise<QuotationBundle | null> {
  return loadBundle(id)
}

export async function createQuotation(data: QuotationInput): Promise<QuotationBundle> {
  const id = await insertQuotationWithNumber(data, {
    status: data.status ?? 'Draft'
  })
  const bundle = loadBundle(id)
  if (!bundle) throw new Error('Failed to create quotation')
  recordAudit({
    action: 'create',
    entityType: 'quotation',
    entityId: bundle.id,
    user: bundle.createdBy
  })
  return bundle
}

export async function updateQuotation(id: number, data: QuotationInput): Promise<QuotationBundle> {
  const db = getDatabase()
  const existing = db.select().from(quotations).where(eq(quotations.id, id)).get()
  if (!existing) throw new Error('Quotation not found')

  const customValues = data.customValues ?? []
  const items = data.items ?? []
  const charges = data.charges ?? []
  assertCustomValues(customValues)

  const totals = computeTotals(items, charges, data.discountTotal ?? 0)
  const nextStatus = data.status ?? existing.status
  const templateChanged = data.templateId !== existing.templateId
  const statusChanged = nextStatus !== existing.status

  db.update(quotations)
    .set({
      date: data.date,
      customerId: data.customerId,
      templateId: data.templateId,
      status: nextStatus,
      currency: data.currency ?? existing.currency,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      notesInternal: emptyToNull(data.notesInternal),
      notesCustomer: emptyToNull(data.notesCustomer),
      updatedAt: now()
    })
    .where(eq(quotations.id, id))
    .run()

  replaceChildren(id, customValues, items, charges, totals)

  const bundle = loadBundle(id)
  if (!bundle) throw new Error('Quotation not found after update')

  recordAudit({
    action: 'edit',
    entityType: 'quotation',
    entityId: bundle.id,
    user: bundle.createdBy
  })
  if (templateChanged) {
    recordAudit({
      action: 'template_change',
      entityType: 'quotation',
      entityId: bundle.id,
      user: bundle.createdBy
    })
  }
  if (statusChanged) {
    recordAudit({
      action: nextStatus === 'Finalized' ? 'finalize' : 'status_change',
      entityType: 'quotation',
      entityId: `${bundle.id}:${nextStatus}`,
      user: bundle.createdBy
    })
  }
  return bundle
}

export async function setQuotationStatus(id: number, status: QuotationStatus): Promise<QuotationBundle> {
  const db = getDatabase()
  const existing = db.select().from(quotations).where(eq(quotations.id, id)).get()
  if (!existing) throw new Error('Quotation not found')

  db.update(quotations)
    .set({ status, updatedAt: now() })
    .where(eq(quotations.id, id))
    .run()

  const bundle = loadBundle(id)
  if (!bundle) throw new Error('Quotation not found')
  recordAudit({
    action: status === 'Finalized' ? 'finalize' : 'status_change',
    entityType: 'quotation',
    entityId: `${bundle.id}:${status}`,
    user: bundle.createdBy
  })
  return bundle
}

export async function finalizeQuotation(id: number): Promise<QuotationBundle> {
  return setQuotationStatus(id, 'Finalized')
}

export async function removeQuotation(id: number): Promise<void> {
  assertQuotationId(id)
  const db = getDatabase()
  const existing = db.select().from(quotations).where(eq(quotations.id, id)).get()
  if (!existing) throw new Error('Quotation not found')
  if (existing.deletedAt) return
  db.update(quotations)
    .set({ deletedAt: now(), updatedAt: now() })
    .where(eq(quotations.id, id))
    .run()
  recordAudit({
    action: 'delete',
    entityType: 'quotation',
    entityId: existing.quotationNumber,
    user: existing.createdBy
  })
}

export async function restoreQuotation(id: number): Promise<QuotationBundle> {
  assertQuotationId(id)
  const db = getDatabase()
  const existing = db.select().from(quotations).where(eq(quotations.id, id)).get()
  if (!existing) throw new Error('Quotation not found')
  if (!existing.deletedAt) {
    const current = loadBundle(id)
    if (!current) throw new Error('Quotation not found')
    return current
  }
  db.update(quotations)
    .set({ deletedAt: null, updatedAt: now() })
    .where(eq(quotations.id, id))
    .run()
  const bundle = loadBundle(id)
  if (!bundle) throw new Error('Quotation not found')
  recordAudit({
    action: 'restore',
    entityType: 'quotation',
    entityId: existing.quotationNumber,
    user: existing.createdBy
  })
  return bundle
}

function bundleToInput(bundle: QuotationBundle, overrides?: Partial<QuotationInput>): QuotationInput {
  return {
    date: overrides?.date ?? bundle.date,
    customerId: overrides?.customerId ?? bundle.customerId,
    templateId: overrides?.templateId ?? bundle.templateId,
    status: overrides?.status ?? 'Draft',
    currency: overrides?.currency ?? bundle.currency,
    discountTotal: overrides?.discountTotal ?? bundle.discountTotal,
    notesInternal: overrides?.notesInternal ?? bundle.notesInternal,
    notesCustomer: overrides?.notesCustomer ?? bundle.notesCustomer,
    customValues: bundle.customValues.map((value) => ({
      fieldDefinitionId: value.fieldDefinitionId,
      value: value.value
    })),
    items: bundle.items.map((item) => ({
      productId: item.productId,
      qty: item.qty,
      rate: item.rate,
      discount: item.discount,
      discountType: item.discountType,
      taxPercent: item.taxPercent,
      columnValues: item.columnValues
    })),
    charges: bundle.charges.map((charge) => ({
      name: charge.name,
      type: charge.type,
      value: charge.value,
      appliesToSubtotal: charge.appliesToSubtotal
    }))
  }
}

export async function duplicateQuotation(id: number): Promise<QuotationBundle> {
  const source = loadBundle(id)
  if (!source) throw new Error('Quotation not found')
  if (source.deletedAt) throw new Error('Restore this quotation from the bin before duplicating it')

  const newId = await insertQuotationWithNumber(bundleToInput(source, { status: 'Draft' }), {
    status: 'Draft',
    parentQuotationId: null,
    revisionNumber: 0
  })

  const bundle = loadBundle(newId)
  if (!bundle) throw new Error('Failed to duplicate quotation')
  recordAudit({
    action: 'duplicate',
    entityType: 'quotation',
    entityId: `${id}->${bundle.id}`
  })
  return bundle
}

export async function reviseQuotation(id: number): Promise<QuotationBundle> {
  assertQuotationId(id)
  const db = getDatabase()
  const source = loadBundle(id)
  if (!source) throw new Error('Quotation not found')
  if (source.deletedAt) throw new Error('Restore this quotation from the bin before revising it')

  const nextRevision = source.revisionNumber + 1
  db.update(quotations)
    .set({ revisionNumber: nextRevision, updatedAt: now() })
    .where(eq(quotations.id, id))
    .run()

  const bundle = loadBundle(id)
  if (!bundle) throw new Error('Failed to revise quotation')
  recordAudit({
    action: 'revise',
    entityType: 'quotation',
    entityId: `${bundle.quotationNumber}:R${nextRevision}`,
    user: bundle.createdBy
  })
  return bundle
}
