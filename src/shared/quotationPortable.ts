import { QUOTATION_STATUSES, type DiscountType, type QuotationStatus } from './quotation'

export const QUOTELY_QUOTATION_FORMAT = 'quotely-quotation'
export const QUOTELY_QUOTATION_FORMAT_VERSION = 1 as const

export type PortableCustomer = {
  name: string
  companyName?: string | null
  contactPerson?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  billingAddress?: string | null
}

export type PortableCustomValue = {
  fieldKey: string
  value: string | null
}

export type PortableItem = {
  itemCode?: string | null
  qty: number
  rate: number
  discount?: number
  discountType?: DiscountType
  taxPercent?: number
  columnValues?: Record<string, unknown>
}

export type PortableCharge = {
  name: string
  type: 'percentage' | 'fixed'
  value: number
  appliesToSubtotal?: boolean
}

export type PortableQuotation = {
  quotationNumber: string
  revisionNumber?: number
  date: string
  status?: string
  currency?: string
  discountTotal?: number
  notesInternal?: string | null
  notesCustomer?: string | null
  customer: PortableCustomer
  templateName?: string | null
  customValues?: PortableCustomValue[]
  items: PortableItem[]
  charges?: PortableCharge[]
}

export type PortableQuotationFile = {
  format: typeof QUOTELY_QUOTATION_FORMAT
  version: number
  quotations: PortableQuotation[]
}

export type ParsePortableResult = {
  quotations: PortableQuotation[]
  warnings: string[]
}

export function isPortableQuotationFile(value: unknown): value is PortableQuotationFile {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    record.format === QUOTELY_QUOTATION_FORMAT &&
    Array.isArray(record.quotations)
  )
}

export function parseCsvText(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  const pushRow = (): void => {
    if (row.length === 0 && cell === '' && rows.length === 0) return
    row.push(cell)
    cell = ''
    if (row.some((value) => value.trim() !== '')) rows.push(row)
    row = []
  }

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
      continue
    }
    if (ch === ',') {
      row.push(cell)
      cell = ''
      continue
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1
      pushRow()
      continue
    }
    cell += ch
  }
  if (cell !== '' || row.length > 0) pushRow()
  return rows
}

function headerIndex(headers: string[]): Map<string, number> {
  const map = new Map<string, number>()
  headers.forEach((header, index) => {
    map.set(header.trim().toLowerCase(), index)
  })
  return map
}

function cell(row: string[], index: Map<string, number>, name: string): string {
  const at = index.get(name.toLowerCase())
  if (at == null) return ''
  return (row[at] ?? '').trim()
}

function parseNumber(raw: string): number {
  const cleaned = raw.replace(/,/g, '').replace(/inr/i, '').trim()
  if (!cleaned) return 0
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : 0
}

function parseDate(raw: string): string {
  const trimmed = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10)
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmy) {
    const day = dmy[1].padStart(2, '0')
    const month = dmy[2].padStart(2, '0')
    return `${dmy[3]}-${month}-${day}`
  }
  return new Date().toISOString().slice(0, 10)
}

function parseStatus(raw: string): QuotationStatus | undefined {
  const trimmed = raw.trim()
  return (QUOTATION_STATUSES as readonly string[]).includes(trimmed)
    ? (trimmed as QuotationStatus)
    : undefined
}

export function portableQuotationsFromCsv(text: string): ParsePortableResult {
  const table = parseCsvText(text)
  const warnings: string[] = []
  if (table.length < 2) {
    return { quotations: [], warnings: ['CSV file has no quotation rows.'] }
  }
  const index = headerIndex(table[0])
  if (!index.has('quotationnumber')) {
    return {
      quotations: [],
      warnings: ['This CSV is not a Quotely quotation export (missing quotationNumber).']
    }
  }

  const grouped = new Map<string, PortableQuotation>()
  for (const row of table.slice(1)) {
    const quotationNumber = cell(row, index, 'quotationNumber')
    if (!quotationNumber) continue
    let quote = grouped.get(quotationNumber)
    if (!quote) {
      const customerName = cell(row, index, 'customer') || 'Imported customer'
      const customValues: PortableCustomValue[] = []
      const salesExecutive = cell(row, index, 'salesExecutive')
      const designerName = cell(row, index, 'designerName')
      if (salesExecutive) customValues.push({ fieldKey: 'salesExecutive', value: salesExecutive })
      if (designerName) customValues.push({ fieldKey: 'designerName', value: designerName })
      quote = {
        quotationNumber,
        revisionNumber: Math.round(parseNumber(cell(row, index, 'revision'))),
        date: parseDate(cell(row, index, 'date')),
        status: parseStatus(cell(row, index, 'status')),
        currency: cell(row, index, 'currency') || 'INR',
        discountTotal: parseNumber(cell(row, index, 'discountTotal')),
        notesCustomer: cell(row, index, 'notes') || null,
        customer: { name: customerName },
        templateName: cell(row, index, 'template') || null,
        customValues,
        items: [],
        charges: []
      }
      grouped.set(quotationNumber, quote)
    }

    const description = cell(row, index, 'description')
    const category = cell(row, index, 'category')
    const subtype = cell(row, index, 'subtype')
    const unit = cell(row, index, 'unit')
    const qty = parseNumber(cell(row, index, 'qty'))
    const rate = parseNumber(cell(row, index, 'rate'))
    const emptyItem = !description && !category && qty === 0 && rate === 0
    if (emptyItem) continue
    quote.items.push({
      qty,
      rate,
      columnValues: {
        category,
        description,
        subtype,
        unit
      }
    })
  }

  const quotations = [...grouped.values()]
  if (quotations.length === 0) warnings.push('No quotations were found in the CSV.')
  return { quotations, warnings }
}

export function portableQuotationsFromJson(text: string): ParsePortableResult {
  const warnings: string[] = []
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    return { quotations: [], warnings: ['File is not valid JSON.'] }
  }

  const list: unknown[] = isPortableQuotationFile(parsed)
    ? parsed.quotations
    : parsed && typeof parsed === 'object' && 'quotationNumber' in (parsed as object)
      ? [parsed]
      : Array.isArray(parsed)
        ? parsed
        : []

  if (list.length === 0) {
    return { quotations: [], warnings: ['JSON file has no quotations.'] }
  }

  const quotations: PortableQuotation[] = []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Partial<PortableQuotation>
    const quotationNumber = String(record.quotationNumber ?? '').trim()
    const customerName = String(record.customer?.name ?? '').trim()
    if (!quotationNumber || !customerName) {
      warnings.push('Skipped a quotation that was missing a number or customer name.')
      continue
    }
    quotations.push({
      quotationNumber,
      revisionNumber: record.revisionNumber,
      date: parseDate(String(record.date ?? '')),
      status: record.status,
      currency: record.currency,
      discountTotal: record.discountTotal,
      notesInternal: record.notesInternal,
      notesCustomer: record.notesCustomer,
      customer: {
        name: customerName,
        companyName: record.customer?.companyName,
        contactPerson: record.customer?.contactPerson,
        phone: record.customer?.phone,
        email: record.customer?.email,
        address: record.customer?.address,
        billingAddress: record.customer?.billingAddress
      },
      templateName: record.templateName,
      customValues: record.customValues,
      items: Array.isArray(record.items) ? record.items : [],
      charges: Array.isArray(record.charges) ? record.charges : []
    })
  }
  return { quotations, warnings }
}

export function parsePortableQuotations(filename: string, text: string): ParsePortableResult {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.json')) return portableQuotationsFromJson(text)
  if (lower.endsWith('.csv')) return portableQuotationsFromCsv(text)
  const trimmed = text.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return portableQuotationsFromJson(text)
  return portableQuotationsFromCsv(text)
}

export function buildPortableFile(quotations: PortableQuotation[]): PortableQuotationFile {
  return {
    format: QUOTELY_QUOTATION_FORMAT,
    version: QUOTELY_QUOTATION_FORMAT_VERSION,
    quotations
  }
}
