import type {
  CompanyProfile,
  Customer,
  ItemColumnDefinition,
  QuotationBundle
} from './types'

export type PrintField = {
  fieldKey: string
  label: string
  value: string
  displayOrder: number
}

export type PrintTermsBlock = {
  title: string
  body: string
}

export type QuotationDocumentModel = {
  quotation: QuotationBundle
  company: CompanyProfile | null
  customer: Customer | null
  printFields: PrintField[]
  printColumns: ItemColumnDefinition[]
  /** Edited item-table header labels for this quotation, keyed by column key (+ `srNo`). */
  tableHeaders: Record<string, string>
  terms: PrintTermsBlock[]
  logoDataUrl: string | null
  signatureDataUrl: string | null
  /** Letterhead banner printed at the top of quote pages (null when not installed). */
  letterheadDataUrl: string | null
  /** Brand strip used in the quotation page header (null when not installed). */
  headerBrandDataUrl: string | null
  /** Bank / payment QR code shown next to bank details (null when not installed). */
  bankQrDataUrl: string | null
  /** QR codes printed at the end of the document, below the terms & conditions. */
  documentQrs: Array<{ label: string; dataUrl: string }>
  /** Relative asset path → data URL for line-item / product images. */
  assetDataUrls: Record<string, string>
  /** Data URL for the drill icon next to Installation charges. */
  installationIconDataUrl: string | null
  /** Data URL for the tempo icon next to Transportation Charges. */
  transportIconDataUrl: string | null
}

export function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 80) || 'Customer'
}

export function buildQuotationPdfFilename(
  quotationNumber: string,
  customerName: string | null | undefined
): string {
  const numberPart = sanitizeFilenamePart(quotationNumber)
  const customerPart = sanitizeFilenamePart(customerName ?? 'Customer')
  return `Quotation_${numberPart}_${customerPart}.pdf`
}

export function buildQuotationCsvFilename(
  quotationNumber: string,
  customerName: string | null | undefined
): string {
  const numberPart = sanitizeFilenamePart(quotationNumber)
  const customerPart = sanitizeFilenamePart(customerName ?? 'Customer')
  return `Quotation_${numberPart}_${customerPart}.csv`
}
