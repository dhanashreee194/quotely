import {
  SILEX_LETTERHEAD_ADDRESS_LINE_1,
  SILEX_LETTERHEAD_ADDRESS_LINE_2,
  SILEX_LETTERHEAD_NAME,
  SILEX_LETTERHEAD_TAGLINE,
  SILEX_LETTERHEAD_WEBSITE_HREF,
  SILEX_LETTERHEAD_WEBSITE_LABEL
} from '../../../shared/letterhead'
import './SilexLetterhead.css'

type Props = {
  /** Data URL for the original SILEX brand logo crop (from SILEX KITCHEN.docx). */
  logoDataUrl: string | null
  className?: string
}

/**
 * First-page letterhead from SILEX KITCHEN.docx — isolated reusable block.
 * Table layout (~46–48% left / remaining right) with a thin vertical separator.
 */
export default function SilexLetterhead({ logoDataUrl, className }: Props): React.JSX.Element {
  return (
    <table
      className={['silex-letterhead', className].filter(Boolean).join(' ')}
      role="presentation"
      cellPadding={0}
      cellSpacing={0}
    >
      <tbody>
        <tr>
          <td className="silex-letterhead-left">
            {logoDataUrl ? (
              <img className="silex-letterhead-logo" src={logoDataUrl} alt="SILEX KITCHEN" />
            ) : (
              <div className="silex-letterhead-logo-fallback">SILEX KITCHEN</div>
            )}
            <p className="silex-letterhead-tagline">{SILEX_LETTERHEAD_TAGLINE}</p>
          </td>
          <td className="silex-letterhead-divider-cell" aria-hidden>
            <div className="silex-letterhead-divider" />
          </td>
          <td className="silex-letterhead-right">
            <p className="silex-letterhead-name">{SILEX_LETTERHEAD_NAME}</p>
            <p className="silex-letterhead-address">{SILEX_LETTERHEAD_ADDRESS_LINE_1}</p>
            <p className="silex-letterhead-address">{SILEX_LETTERHEAD_ADDRESS_LINE_2}</p>
            <a
              className="silex-letterhead-email"
              href={SILEX_LETTERHEAD_WEBSITE_HREF}
              target="_blank"
              rel="noreferrer"
            >
              {SILEX_LETTERHEAD_WEBSITE_LABEL}
            </a>
          </td>
        </tr>
      </tbody>
    </table>
  )
}
