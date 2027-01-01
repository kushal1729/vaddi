import { expect, it } from 'vitest'
import { findPeople, sortPeople } from './people'

const people = [
  { id: 'a', name: 'Ravi Kumar', phone: '98765 43210', place: 'Kadapa' },
  { id: 'b', name: 'Ravi Kumar', phone: '+91 90000 11111', place: null },
  { id: 'c', name: 'లక్ష్మి దేవి', phone: null, place: 'నెల్లూరు' },
]
const found = (typed: string) => findPeople(people, typed).map((p) => p.id).join('')

it('finds people by name, place or phone, and keeps two with one name apart', () => {
  expect(found('')).toBe('abc')
  expect(found('RAVI')).toBe('ab')
  expect(found(' kumar  kadapa ')).toBe('a') // words in any order, from name and place together
  expect(found('లక్ష్మి')).toBe('c')
  expect(found('nobody')).toBe('')
})

it('finds a phone however it is written', () => {
  for (const typed of ['9876543210', '98765 43210', '+91 98765-43210', '098765 43210', '43210']) expect(found(typed), typed).toBe('a')
  expect(found('90000')).toBe('b')
})

it('puts whoever has waited longest first, and those without a score last', () => {
  const one = (id: string, name: string, overdue: number, score: number | null) => ({ id, name, overdue, score: { score } as never })
  const all = [one('a', 'Asha', 0, 90), one('b', 'Bala', 500, 40), one('c', 'Chitti', 900, null), one('d', 'Devi', 0, null)]
  const due = new Map([['a', '2027-01-05'], ['b', '2026-12-01'], ['c', '2026-12-01']])
  const order = (by: Parameters<typeof sortPeople>[1]) => sortPeople(all, by, due).map((p) => p.id).join('')
  expect([order('attention'), order('score'), order('name')]).toEqual(['cbad', 'abcd', 'abcd'])
})
