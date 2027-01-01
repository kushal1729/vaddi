import { expect, it } from 'vitest'
import { instalments, interestBetween, keptEachMonth, readRate, writeRate } from './sums'

const LAKH = 1_00_000_00

it('works out interest between two days, simple or joining the principal every year', () => {
  const sum = { principal: LAKH, annualBps: 2400, from: '2025-01-15', to: '2026-02-25', yearly: false, broken: 'days' } as const
  // 13 months and 10 days at ₹2,000 a month.
  expect(interestBetween(sum)).toEqual({ months: 13, days: 10, interest: 26_666_67, total: 1_26_666_67 })
  expect(interestBetween({ ...sum, broken: 'half' }).interest).toBe(27_000_00)
  expect(interestBetween({ ...sum, broken: 'full' }).interest).toBe(28_000_00)
  // After a year ₹24,000 has joined, so the last 40 days are on ₹1,24,000.
  expect(interestBetween({ ...sum, yearly: true }).interest).toBe(24_000_00 + 3_306_67)
  expect(interestBetween({ ...sum, to: sum.from })).toEqual({ months: 0, days: 0, interest: 0, total: LAKH })
})

it('turns vaddi into % a year and back', () => {
  expect([readRate('vaddi', '2'), readRate('vaddi', '1.50'), readRate('yearly', '10.5 %'), readRate('vaddi', '0.875')]).toEqual([2400, 1800, 1050, 1050])
  expect([readRate('yearly', '10,5'), readRate('vaddi', '0,875'), readRate('vaddi', '₹౨'), readRate('vaddi', '2.')]).toEqual([1050, 1050, 2400, 2400]) // typed the way people type
  expect([writeRate('vaddi', 1050), writeRate('yearly', 1050), writeRate('vaddi', 2400), writeRate('yearly', 2400)]).toEqual(['0.875', '10.5', '2', '24'])
  for (let bps = 0; bps <= 6000; bps++) for (const kind of ['vaddi', 'yearly'] as const) expect(readRate(kind, writeRate(kind, bps))).toBe(bps)
  expect([readRate('vaddi', ''), readRate('vaddi', '2x'), readRate('yearly', '-1'), readRate('yearly', '1000.01')]).toEqual([null, null, null, null])
})

it('compares what is lent with what the bank charges', () => {
  expect(keptEachMonth(LAKH, 2400, 1050)).toBe(1_125_00) // ₹2 vaddi against 10.5%
  expect(keptEachMonth(LAKH, 600, 1200)).toBe(-500_00)
})

it('works out an EMI and what it costs in all', () => {
  const { emi, interest, total } = instalments(LAKH, 1050, 12)
  expect(emi).toBe(8_814_86)
  expect(Math.abs(interest - (12 * emi - LAKH))).toBeLessThan(12) // the last instalment takes up the rounding
  expect(total).toBe(LAKH + interest)
  expect(instalments(12_000_00, 0, 12)).toEqual({ emi: 1_000_00, interest: 0, total: 12_000_00 })
})
