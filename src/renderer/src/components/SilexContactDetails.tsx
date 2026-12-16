import './SilexLetterhead.css'
import {
  SILEX_FOOTER_ADDRESS,
  SILEX_LETTERHEAD_EMAIL,
  SILEX_LETTERHEAD_EMAIL_HREF,
  SILEX_LETTERHEAD_PHONES,
  SILEX_LETTERHEAD_WEBSITE_HREF,
  SILEX_LETTERHEAD_WEBSITE_LABEL,
  silexContactIconSvg
} from '../../../shared/letterhead'

type Layout = 'header' | 'footer'

function ContactIcon({ kind }: { kind: 'phone' | 'globe' | 'mail' }): React.JSX.Element {
  return (
    <span
      className="silex-contact-icon"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: silexContactIconSvg(kind, 11) }}
    />
  )
}

/** Address, phones, website and email — used by the letterhead and About-page footer. */
export default function SilexContactDetails({ layout }: { layout: Layout }): React.JSX.Element {
  const phones = (
    <span className="silex-contact-group">
      <ContactIcon kind="phone" />
      {SILEX_LETTERHEAD_PHONES.map((phone, index) => (
        <span key={phone.href}>
          {index > 0 ? ' | ' : null}
          <a href={phone.href}>{phone.label}</a>
        </span>
      ))}
    </span>
  )
  const website = (
    <span className="silex-contact-group">
      <ContactIcon kind="globe" />
      <a href={SILEX_LETTERHEAD_WEBSITE_HREF} target="_blank" rel="noreferrer">
        {SILEX_LETTERHEAD_WEBSITE_LABEL}
      </a>
    </span>
  )
  const email = (
    <span className="silex-contact-group">
      <ContactIcon kind="mail" />
      <a href={SILEX_LETTERHEAD_EMAIL_HREF}>{SILEX_LETTERHEAD_EMAIL}</a>
    </span>
  )

  if (layout === 'header') {
    return (
      <div className="silex-contact silex-contact-header">
        <div className="silex-contact-row">{phones}</div>
        <div className="silex-contact-row">
          {website}
          {email}
        </div>
      </div>
    )
  }

  return (
    <div className="silex-contact silex-contact-footer">
      <div className="silex-contact-address">{SILEX_FOOTER_ADDRESS}</div>
      <div className="silex-contact-row">
        {phones}
        {website}
      </div>
      <div className="silex-contact-row">{email}</div>
    </div>
  )
}
