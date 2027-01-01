import { expect, it } from 'vitest'
import { formatPaise, parseRupees } from './money'

it.each([
  ['1,00,000', 1_00_000_00], ['₹ 2', 200], ['1.5', 150], ['0.07', 7], ['1.005', null],
  ['', null], ['-5', null], ['1e5', null], ['abc', null], ['99999999999999999', null],
  ['2,5', 250], ['1.000,50', 1_000_50], ['1,00,00', null], ['100,000.50', 1_00_000_50], ['१,००,०००', 1_00_000_00], ['౨.౫', 250],
])('parses %j', (text, paise) => expect(parseRupees(text)).toBe(paise))

it('groups rupees the Indian way', () => {
  expect(formatPaise(1_00_000_00)).toBe('₹1,00,000')
  expect(formatPaise(2_666_67)).toBe('₹2,666.67')
})
