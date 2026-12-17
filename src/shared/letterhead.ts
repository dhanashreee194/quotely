/** Copy for the repeating Silex letterhead (app preview + PDF header template). */

export const SILEX_LETTERHEAD_NAME = 'SILEX KITCHEN'

export const SILEX_LETTERHEAD_TAGLINE =
  'MODULAR KITCHEN | MODULAR FURNITURE | OFFICE FURNITURE'

export const SILEX_LETTERHEAD_ACCENT = '#8c2f7c'

export const SILEX_LETTERHEAD_ADDRESS_LINE_1 =
  '3, 8, 9 & 10, SHOWROOM – DHARMBHAKTI COMPLEX, OPP. BURKULE LAWNS,'

export const SILEX_LETTERHEAD_ADDRESS_LINE_2 =
  'AMBAD LINK ROAD, NEAR SYMBIOSIS COLLEGE, NASHIK 422009'

/** Title-case address used in the About-page footer. */
export const SILEX_FOOTER_ADDRESS =
  '3, 8, 9 & 10, Showroom, Dharmbhakti Complex, Opp. Burkule Lawns, Ambad Link Road, Near Symbiosis College, Nashik 422 009'

export const SILEX_LETTERHEAD_WEBSITE_HREF = 'https://www.silexkitchen.com'

export const SILEX_LETTERHEAD_WEBSITE_LABEL = 'www.silexkitchen.com'

export const SILEX_LETTERHEAD_EMAIL = 'admin@silexkitchen.com'

export const SILEX_LETTERHEAD_EMAIL_HREF = 'mailto:admin@silexkitchen.com'

export const SILEX_LETTERHEAD_PHONES: Array<{ label: string; href: string }> = [
  { label: '02534032194', href: 'tel:+912534032194' },
  { label: '9119439627', href: 'tel:+919119439627' }
]

const ICON_PATHS: Record<'phone' | 'globe' | 'mail', string> = {
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.81.36 1.6.7 2.34a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.74-1.27a2 2 0 0 1 2.11-.45c.74.34 1.53.57 2.34.7A2 2 0 0 1 22 16.92z"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'
}

export function silexContactIconSvg(kind: 'phone' | 'globe' | 'mail', size = 11): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${SILEX_LETTERHEAD_ACCENT}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[kind]}</svg>`
}

function contactLinkHtml(
  href: string,
  label: string,
  color: string,
  underline = true
): string {
  const decoration = underline ? 'underline' : 'none'
  const weight = underline ? '600' : '700'
  return `<a href="${href}" style="color:${color};text-decoration:${decoration};font-weight:${weight};">${label}</a>`
}

function phonesHtml(color: string, underline = true): string {
  return SILEX_LETTERHEAD_PHONES.map((phone) =>
    contactLinkHtml(phone.href, phone.label, color, underline)
  ).join(' | ')
}

/** Compact contact lines for the Chromium PDF header template (inline styles only). */
export function silexHeaderContactHtml(): string {
  const ink = '#111111'
  const link = '#0563c1'
  const icon = (kind: 'phone' | 'globe' | 'mail'): string =>
    `<span style="display:inline-block;vertical-align:middle;margin-right:4px;line-height:0;">${silexContactIconSvg(kind, 11)}</span>`
  return `<div style="margin-top:2px;font-size:7.4pt;line-height:1.4;color:${ink};font-family:Arial,'Helvetica Neue',sans-serif;">
<div style="white-space:nowrap;">${icon('phone')}${phonesHtml(ink, false)}</div>
<div>${icon('globe')}${contactLinkHtml(SILEX_LETTERHEAD_WEBSITE_HREF, SILEX_LETTERHEAD_WEBSITE_LABEL, link)}<span style="display:inline-block;width:10px;"></span>${icon('mail')}${contactLinkHtml(SILEX_LETTERHEAD_EMAIL_HREF, SILEX_LETTERHEAD_EMAIL, link)}</div>
</div>`
}
