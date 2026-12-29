const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 })

export const formatPaise = (paise: number) => rupees.format(paise / 100)
/** For a box already labelled ₹. */
export const plainAmount = (paise: number) => formatPaise(paise).replace('₹', '')

/** Reads "1,00,000.50" exactly, without decimal arithmetic. Returns null when it is not an amount. */
export function parseRupees(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.replace(/[₹,\s]/g, ''))
  if (!match) return null
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return paise <= 1e15 ? paise : null
}

/** Reads "10.5" percent as 1050 basis points. */
export const parsePercent = (text: string) => parseRupees(text.replace('%', ''))

/** Today in India, as YYYY-MM-DD. */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
