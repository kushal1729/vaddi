import type { Person } from './book'
import { fullPhone } from './place'

const plain = (text: string) => text.normalize().toLocaleLowerCase()

/** People whose name, place or phone holds everything typed. A phone is found with or without spaces and the country code. */
export function findPeople<T extends Pick<Person, 'name' | 'phone' | 'place'>>(people: T[], typed: string): T[] {
  const words = plain(typed).split(/\s+/).filter(Boolean)
  const digits = typed.replace(/\D/g, '').replace(/^0+/, '')
  const isPhone = digits.length > 3 && /^[\d\s()+.-]+$/.test(typed)
  return people.filter(({ name, phone, place }) => {
    if (isPhone && phone && fullPhone(phone).includes(digits)) return true
    const known = plain([name, place, phone].join(' '))
    return words.every((word) => known.includes(word))
  })
}

export const orders = ['attention', 'score', 'name'] as const
export type Order = (typeof orders)[number]
/** `due` holds the first day that matters for each person: the longest wait comes first, then whoever is next. */
export function sortPeople<T extends Pick<Person, 'id' | 'name' | 'overdue' | 'score'>>(people: T[], order: Order, due: Map<string, string>): T[] {
  const day = (person: T) => due.get(person.id) ?? '9999'
  const by: Record<Order, (a: T, b: T) => number> = {
    attention: (a, b) => day(a).localeCompare(day(b)) || b.overdue - a.overdue,
    score: (a, b) => (b.score.score ?? -1) - (a.score.score ?? -1),
    name: () => 0,
  }
  return people.toSorted((a, b) => by[order](a, b) || a.name.localeCompare(b.name))
}
