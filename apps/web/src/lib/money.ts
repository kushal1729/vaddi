import { LARGEST } from '@vaddi/engine'
import { lookOf } from './place'

export { today } from './place'

export const formatPaise = (paise: number) => lookOf().money.format(paise / 100)
/** For a chart's axis: ₹1.5L, $20K. */
export const shortAmount = (paise: number) => lookOf().short.format(paise / 100)
/** How many of something, which is not money. */
export const formatCount = (count: number) => lookOf().count.format(count)
export const shortCount = (count: number) => lookOf().shortCount.format(count)
export const formatSize = (bytes: number) => `${lookOf().count.format(Math.round(bytes / 1e5) / 10)} MB`
/** For a box whose label already shows the currency. */
export const plainAmount = (paise: number) => formatPaise(paise).replace(lookOf().symbol, '').trim()

/** Reads "1,00,000.50" exactly, without decimal arithmetic. Returns null when it is not an amount. */
export function parseRupees(text: string): number | null {
  const typed = text.replace(lookOf().symbol, '').replace(/[₹\s]/g, '').replace(/[\u0966-\u096f\u0c66-\u0c6f]/g, (digit) => String((digit.charCodeAt(0) & 15) - 6)) // Hindi and Telugu digits
  // "2,5" is two and a half in much of the world. Elsewhere a comma has three digits after the last one, so anything else is a slip.
  const plain = /^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(typed) ? typed.replaceAll('.', '').replace(',', '.')
    : /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(typed) ? typed.replaceAll(',', '') : typed
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(plain)
  if (!match) return null
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return paise <= LARGEST ? paise : null
}

/** Reads "10.5" percent as 1050 basis points. */
export const parsePercent = (text: string) => parseRupees(text.replace('%', ''))
