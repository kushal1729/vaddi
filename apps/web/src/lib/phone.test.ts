import { expect, test } from 'vitest'
import { isChild } from './phone'

test('only a clear answer that the person is under 18 keeps them out', () => {
  expect(isChild({ status: 'SHARING', ageUpper: 13 })).toBe(true)
  expect(isChild({ status: 'SHARING', ageLower: 13, ageUpper: 15 })).toBe(true)
  expect(isChild({ status: 'SHARING', ageLower: 16, ageUpper: 17 })).toBe(true) // Google's last year
  expect(isChild({ status: 'SHARING', ageLower: 13, ageUpper: 18 })).toBe(true) // Apple's end is not included

  expect(isChild({ status: 'SHARING', ageLower: 18 })).toBe(false)
  expect(isChild({ status: 'SHARING', ageLower: 0, ageUpper: 21 })).toBe(false) // could be either
  expect(isChild({ status: 'SHARING' })).toBe(false)
  for (const status of ['DECLINED_SHARING', 'NOT_AVAILABLE'] as const) expect(isChild({ status, ageLower: 0, ageUpper: 13 })).toBe(false)
})
