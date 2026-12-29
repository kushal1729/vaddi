import { afterEach, expect, it } from 'vitest'
import { translate } from '@/i18n/all'
import { formatPaise, parseRupees, plainAmount } from './money'
import { countries, fullPhone, setPlace, today } from './place'

const at = (country: string, time_zone = 'UTC') => setPlace({ country, time_zone })
afterEach(() => at('IN', 'Asia/Kolkata'))

it('shows money the way each country writes it', () => {
  expect(formatPaise(1_00_000_00)).toBe('₹1,00,000')
  at('US'); expect(formatPaise(1_00_000_50)).toBe('$100,000.50')
  at('DE'); expect(formatPaise(1_234_50)).toBe('€1,234.50')
  at('PK'); expect(plainAmount(1_00_000_00)).toBe('1,00,000')
})

it('reads back every amount it shows, in every country', () => {
  for (const country of Object.keys(countries)) {
    at(country)
    for (const paise of [0, 5, 1_50, 12_34_567_89]) {
      const shown = plainAmount(paise)
      expect(parseRupees(shown), `${country} ${shown}`).toBe(paise)
      expect(parseRupees(formatPaise(paise)), `${country} ${formatPaise(paise)}`).toBe(paise)
    }
  }
})

it('puts the right currency in the words on screen', () => {
  expect(translate('en', 'amountLent')).toContain('₹')
  at('GB')
  expect(translate('en', 'amountLent')).toContain('£')
  expect(translate('en', 'enterAmount')).toContain('100,000')
})

it('knows today in the lender’s own time zone', () => {
  const days = new Set(['Pacific/Kiritimati', 'Pacific/Pago_Pago'].map((zone) => today(zone))) // 25 hours apart, so never the same day
  expect(days.size).toBe(2)
  expect(today('Not/AZone')).toMatch(/^\d{4}-\d\d-\d\d$/)
})

it('adds the country code to a phone number only when it is missing', () => {
  expect(['98765 43210', '098765-43210', '+91 98765 43210', '919876543210', '0091 9876543210'].map(fullPhone)).toEqual(Array(5).fill('919876543210'))
  at('GB'); expect(['07700 900123', '+44 7700 900123', '00447700900123'].map(fullPhone)).toEqual(Array(3).fill('447700900123'))
})
