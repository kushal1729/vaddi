import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { forgetLock, isPin, keepLock, lockOf, newLock, pauseAfter, waitLeft } from './app-lock'

const kept = new Map<string, string>()
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) })
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-30T10:00:00Z') })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('opens with the right PIN only, and never keeps the PIN itself', async () => {
  keepLock(await newLock('me', '4826', null))
  expect([...kept.values()].join()).not.toContain('4826')
  expect(await isPin('me', '4827')).toBe(false)
  expect(lockOf('me')!.tries).toBe(1)
  expect(await isPin('me', '4826')).toBe(true)
  expect(lockOf('me')!.tries).toBe(0)
})

it('belongs to the person who chose it', async () => {
  keepLock(await newLock('me', '4826', null))
  expect(lockOf('someone else')).toBeNull()
  forgetLock()
  expect(lockOf('me')).toBeNull()
})

it('keeps the other choices when the PIN changes, but not the old PIN', async () => {
  const first = { ...await newLock('me', '4826', null), after: '15', finger: true, tries: 3 } as const
  const next = await newLock('me', '4826', first)
  expect(next).toMatchObject({ after: '15', finger: true, tries: 0 })
  expect(next.hash).not.toBe(first.hash) // the salt is new each time
})

it('slows down after five wrong tries: 30 seconds, then twice as long each time, up to an hour', async () => {
  expect([1, 4, 5, 6, 7, 30].map(pauseAfter)).toEqual([0, 0, 30_000, 60_000, 120_000, 3_600_000])
  keepLock({ ...await newLock('me', '4826', null), tries: 4 })
  expect(await isPin('me', '0000')).toBe(false)
  expect(waitLeft(lockOf('me')!)).toBe(30_000)
  expect(await isPin('me', '4826')).toBe(false) // not even the right one, until the wait is over
  expect(lockOf('me')!.tries).toBe(5)
  vi.setSystemTime(Date.now() + 30_000)
  expect(await isPin('me', '4826')).toBe(true)
})

it('never waits longer than the pause, whatever happened to the clock', async () => {
  const lock = { ...await newLock('me', '4826', null), tries: 5, until: Date.now() + 30_000 }
  vi.setSystemTime(Date.now() - 10 * 86_400_000)
  expect(waitLeft(lock)).toBe(30_000)
})
