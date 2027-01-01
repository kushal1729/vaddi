/** Where a lender can be: the currency amounts are shown in, and the code that phone numbers get. */
export const countries: Record<string, [currency: string, phone: string]> = {
  AE: ['AED', '971'], AR: ['ARS', '54'], AT: ['EUR', '43'], AU: ['AUD', '61'], BD: ['BDT', '880'], BE: ['EUR', '32'], BH: ['BHD', '973'], BR: ['BRL', '55'],
  BT: ['BTN', '975'], CA: ['CAD', '1'], CH: ['CHF', '41'], CL: ['CLP', '56'], CN: ['CNY', '86'], CO: ['COP', '57'], CZ: ['CZK', '420'], DE: ['EUR', '49'],
  DK: ['DKK', '45'], EG: ['EGP', '20'], ES: ['EUR', '34'], ET: ['ETB', '251'], FI: ['EUR', '358'], FJ: ['FJD', '679'], FR: ['EUR', '33'], GB: ['GBP', '44'],
  GH: ['GHS', '233'], GR: ['EUR', '30'], HK: ['HKD', '852'], ID: ['IDR', '62'], IE: ['EUR', '353'], IL: ['ILS', '972'], IN: ['INR', '91'], IT: ['EUR', '39'],
  JP: ['JPY', '81'], KE: ['KES', '254'], KH: ['KHR', '855'], KR: ['KRW', '82'], KW: ['KWD', '965'], LK: ['LKR', '94'], MA: ['MAD', '212'], MM: ['MMK', '95'],
  MU: ['MUR', '230'], MV: ['MVR', '960'], MX: ['MXN', '52'], MY: ['MYR', '60'], NG: ['NGN', '234'], NL: ['EUR', '31'], NO: ['NOK', '47'], NP: ['NPR', '977'],
  NZ: ['NZD', '64'], OM: ['OMR', '968'], PE: ['PEN', '51'], PH: ['PHP', '63'], PK: ['PKR', '92'], PL: ['PLN', '48'], PT: ['EUR', '351'], QA: ['QAR', '974'],
  RO: ['RON', '40'], SA: ['SAR', '966'], SE: ['SEK', '46'], SG: ['SGD', '65'], TH: ['THB', '66'], TR: ['TRY', '90'], TZ: ['TZS', '255'], UG: ['UGX', '256'],
  US: ['USD', '1'], VN: ['VND', '84'], ZA: ['ZAR', '27'], ZM: ['ZMW', '260'],
}
export const lakhs = new Set(['IN', 'PK', 'BD', 'NP', 'BT']) // 1,00,000

/** As far ahead as a date can go. The database refuses a later one. */
export const LAST_DAY = '2199-12-31'

export type Place = { country: string; time_zone: string }
/** A first guess from this device. The owner confirms it before the first amount is entered. */
export function guessPlace(): Place {
  const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC'
  const region = time_zone === 'Asia/Kolkata' || time_zone === 'Asia/Calcutta' ? 'IN' : new Intl.Locale(navigator.language).maximize().region
  return { country: region && region in countries ? region : 'US', time_zone }
}

/** The point is always the decimal mark, so what is shown can also be typed. */
function look(country: string) {
  const [currency, phone] = countries[country] ?? countries.IN!
  const locale = lakhs.has(country) ? 'en-IN' : 'en-US'
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger' })
  const short = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 })
  const count = new Intl.NumberFormat(locale), shortCount = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 })
  return { money, short, count, shortCount, phone, symbol: money.formatToParts(0).find((part) => part.type === 'currency')!.value, example: lakhs.has(country) ? '1,00,000' : '100,000' }
}
const looks = new Map<string, ReturnType<typeof look>>()
let here: Place
setPlace(null)

/**
 * Sets whose money and calendar the functions below and in money.ts speak of. It is one setting for the whole page.
 * On the server, call it again after every await: another person's request may have run in between.
 */
export function setPlace(place: Place | null) {
  here = place ?? { country: 'IN', time_zone: 'Asia/Kolkata' } // what the database assumes too
}
export function lookOf() {
  let found = looks.get(here.country)
  if (!found) looks.set(here.country, (found = look(here.country)))
  return found
}
export function today(zone = here.time_zone, now = Date.now()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now)
  } catch {
    return new Date(now).toISOString().slice(0, 10) // a zone this device does not know
  }
}

/** For wa.me and tel links: digits with the country code. A number typed with + or 00 already has one. */
export function fullPhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (/^\s*\+/.test(phone)) return digits
  if (digits.startsWith('00')) return digits.slice(2)
  const local = digits.replace(/^0+/, '')
  const { phone: code } = lookOf()
  return code === '91' && local.length !== 10 ? local : `${code}${local}`
}
