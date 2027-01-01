import { buildBook, type Raw } from './book'
import { everydayWords } from './everyday-words'
import { formatPaise } from './money'
import { showName, tidyName } from './names'
import { setPlace, today as todayThere } from './place'

/*
 * What an AI company sees of the book. People become P1, P2 and so on, and banks B1, B2, because a lender can be a person too.
 * Names and places typed or spoken in a question are replaced as well, across scripts and usual spellings: "రవికి", "Raviki" and
 * "Ravi" are one name. A name written in a way this file does not know goes out as it was typed, and the consent screen says so.
 */

// The scripts of India share one layout, so the same table spells nine of them in Latin letters.
const consonants = 'k kh g gh n ch ch j jh n t th d dh n t th d dh n n p ph b bh m y r r l l l v sh sh s h'.split(' ') // from 0x15
const vowels = 'a a i i u u ri li e e e ai o o o au'.split(' ') // letters from 0x05, signs from 0x3e
function latin(word: string) {
  let out = ''
  let open = false // a consonant waiting for its vowel, which is "a" unless a sign follows
  for (const char of word.toLowerCase().normalize()) {
    const code = char.charCodeAt(0)
    if (code < 0x900 || code > 0xd7f) {
      if (/[\u200C\u200D]/.test(char)) continue
      out += (open ? 'a' : '') + char.normalize('NFD').replace(/\p{M}/gu, '')
      open = false
      continue
    }
    const at = code & 0x7f
    if (at === 0x3c) continue // a dot that only changes the sound a little
    if (at >= 0x3e && at <= 0x4d) out += vowels[at - 0x3d] ?? ''
    else out += (open ? 'a' : '') + (consonants[at - 0x15] ?? vowels[at - 5] ?? (at === 1 || at === 2 ? 'n' : ''))
    open = at >= 0x15 && at <= 0x39
  }
  return open ? `${out}a` : out
}

/** Spellings that sound alike come out the same: Lakshmi and Laxmi, Sita and Seetha, Rao and రావు. */
const alike: [RegExp, string][] = [
  [/ao$/, 'avu'], [/ohn/, 'on'], [/ph/g, 'f'], [/x/g, 'ks'], [/c(?!h)(?=[eiy])/g, 's'], [/c(?!h)|q/g, 'k'], [/ch/g, 'c'], [/z/g, 'j'], [/sh/g, 's'],
  [/([bdgjkt])h/g, '$1'], [/[ao][uw](?![aeiou])/g, 'u'], [/w/g, 'v'], [/[ae]+y?i+|[ae]+y(?![aeiou])|[ei]+/g, 'i'], [/[ou]+/g, 'u'],
  [/ia/g, 'iya'], [/y(?![aiu])/g, 'i'], [/m(?=[pbh])/g, 'n'], [/(.)\1+/g, '$1'], [/h$/, ''], [/(?<=..)a$/, ''],
]
export const soundOf = (word: string) => alike.reduce((sound, [from, to]) => sound.replace(from, to), latin(word))
const stemOf = (sound: string) => sound.replace(/[aiu]$/, '')

// What Telugu and Hindi add to a name: to, from, with, "garu", "ji". In English letters only the ones that rarely end a name.
const added = (list: string) => list.split(' ').map((end) => soundOf(`b${end}`).slice(1)).sort((a, b) => b.length - a.length)
const endings = added('ki ku ni nu tho lo garu gari gariki garini garitho nundi nunchi kosam daggara ne ko se ji')
const latinEndings = added('ki ku tho garu gari gariki garini garitho')

const isLatin = (word: string) => /^[\p{Script=Latin}\p{N}]+$/u.test(word)
const wordsIn = /[\p{L}\p{M}\p{N}\u200C\u200D]+/gu
const wordsOf = (name: string) => tidyName(name).match(wordsIn) ?? []
/** Initials and the like: too short to stand for a person without the rest of the name. */
const isShort = (word: string) => (isLatin(word) ? word.length < 3 : [...new Intl.Segmenter().segment(word)].length < 2)

type Codes = Set<string>
const both = (a: Codes, b: Codes): Codes => new Set([...a].filter((code) => b.has(code)))

/** Finds names in what a person typed, and says whose they could be. */
function nameFinder(known: { code: string; name: string; onlyWhole?: boolean }[]) {
  const index = new Map<string, Codes>()
  const longest = { words: 1 }
  const put = (key: string, code: string) => index.set(key, (index.get(key) ?? new Set()).add(code))
  for (const { code, name, onlyWhole } of known) {
    const words = wordsOf(name)
    longest.words = Math.max(longest.words, words.length)
    if (words.length > 1) put(`whole ${words.join(' ')}`, code)
    if (words.length > 1 && onlyWhole) continue
    for (const word of words) {
      if (words.length > 1 && (isShort(word) || everydayWords.has(word))) { put(`part ${word}`, code); continue }
      const sound = soundOf(word)
      put(`same ${word}`, code)
      put(`sound ${sound}`, code)
      put(`stem ${stemOf(sound)}`, code)
      put(`bones ${isLatin(word)} ${sound.replace(/[aiu]/g, '')}`, code)
      put(`vowels ${code} ${sound.replace(/[aiu]/g, '')} ${sound.replace(/[^aiu]/g, '')}`, code)
    }
  }
  /** Written in another script, a name keeps its consonants and may change one vowel: Mary and మేరీ. */
  function acrossScripts(word: string, sound: string) {
    const bones = sound.replace(/[aiu]/g, ''), sung = sound.replace(/[^aiu]/g, '')
    if (bones.length < 2) return undefined
    const found = [...(index.get(`bones ${!isLatin(word)} ${bones}`) ?? [])].filter((code) =>
      [...sung].some((_, i) => ['a', 'i', 'u'].some((vowel) => index.has(`vowels ${code} ${bones} ${sung.slice(0, i)}${vowel}${sung.slice(i + 1)}`))))
    return found.length ? new Set(found) : undefined
  }
  function find(word: string, startsSentence: boolean): { codes: Codes; end?: string } | undefined {
    const lower = word.toLowerCase().normalize()
    if (everydayWords.has(lower)) {
      const codes = !startsSentence && word !== lower ? index.get(`same ${lower}`) : undefined // "from Will", not "I will"
      return codes && { codes }
    }
    const sound = soundOf(lower)
    const codes = index.get(`sound ${sound}`) ?? (!isLatin(word) && sound.endsWith('u') ? index.get(`sound ${sound.slice(0, -1)}`) : undefined)
    if (codes) return { codes }
    for (const end of isLatin(word) ? latinEndings : endings) {
      const named = sound.endsWith(end) && sound.length > end.length + 1 ? index.get(`stem ${stemOf(sound.slice(0, -end.length))}`) : undefined
      // The ending stays, because it says who gave and who received.
      if (named) return { codes: named, end: Array.from(word, (_, i) => word.slice(i)).find((rest) => soundOf(`b${rest}`).slice(1) === end) }
    }
    const across = acrossScripts(word, sound)
    return across && { codes: across }
  }

  return (text: string) => {
    const words = [...text.matchAll(wordsIn)].map((m) => ({ word: m[0], from: m.index, to: m.index + m[0].length }))
    const joined = (i: number) => /^[\s.]*$/.test(text.slice(words[i - 1]!.to, words[i]!.from))
    let out = ''
    let done = 0
    const replace = (first: number, last: number, codes: Codes, end = '') => {
      out += text.slice(done, words[first]!.from) + [...codes].join('/') + end
      done = words[last]!.to
      return last
    }
    next: for (let i = 0; i < words.length; i++) {
      for (let count = Math.min(longest.words, words.length - i); count > 1; count--) {
        const codes = index.get(`whole ${words.slice(i, i + count).map(({ word }) => word.toLowerCase().normalize()).join(' ')}`)
        if (codes) { i = replace(i, i + count - 1, codes); continue next }
      }
      // One word, and those after it for as long as they fit the same people. Initials count beside a longer word.
      let codes: Codes | undefined, end: string | undefined, sure = false, last = i
      for (let j = i; j < words.length && (j === i || joined(j)); j++) {
        const { word, from } = words[j]!
        const found = find(word, /(^|[.?!।\n])\s*$/.test(text.slice(0, from)))
        const part = found?.codes ?? index.get(`part ${word.toLowerCase().normalize()}`)
        const fits = part && (codes ? both(codes, part) : part)
        if (!fits?.size) break
        codes = fits
        last = j
        end = found?.end
        sure ||= Boolean(found)
        if (end) break
      }
      if (codes && sure) i = replace(i, last, codes, end)
    }
    return out + text.slice(done)
  }
}

/** The book as an AI company may see it, and the two ways between names and codes. */
export function withoutNames(raw: Raw, today?: string) {
  setPlace(raw.lender) // names of loans that share a bank show an amount
  const people = raw.borrowers.map((b, i) => ({ code: `P${i + 1}`, id: b.id, name: showName(b.name), place: b.place }))
  const banks = raw.bankLoans.map((b, i) => ({ code: `B${i + 1}`, name: b.bank_name.trim(), amount: formatPaise(b.principal_paise) }))
  const twice = (all: { name: string }[]) => { const seen = Map.groupBy(all, ({ name }) => name.toLowerCase()); return ({ name }: { name: string }) => seen.get(name.toLowerCase())!.length > 1 }
  const [samePerson, sameBank] = [twice(people), twice(banks)]
  const loansOf = Map.groupBy(raw.loans, (l) => l.borrower_id)
  /** Two people can share a name, and two loans a bank. Then something else has to tell them apart. */
  const shown = new Map([
    ...people.map((p) => [p.code, samePerson(p) ? `${p.name} (${p.place || (loansOf.get(p.id) ?? []).map((l) => `#${l.number}`).join(', ') || p.code})` : p.name] as const),
    ...banks.map((b) => [b.code, sameBank(b) ? `${b.name} (${b.amount})` : b.name] as const),
  ])
  const replace = nameFinder([...people, ...banks, ...people.flatMap(({ code, place }) => (place && wordsOf(place).length ? [{ code, name: place, onlyWhole: true }] : []))])
  const toldApart = [...shown].filter(([, name]) => name.endsWith(')')).sort((a, b) => b[1].length - a[1].length)

  const safe: Raw = {
    ...raw, photos: [], documents: [], deleted: undefined, account: undefined,
    borrowers: raw.borrowers.map((b, i) => ({ ...b, name: people[i]!.code, phone: null, place: null, language: null, notes: null })),
    loans: raw.loans.map((l) => ({ ...l, notes: null, pledged: null, guarantor: null })),
    bankLoans: raw.bankLoans.map((b, i) => ({ ...b, bank_name: banks[i]!.code, notes: null })),
    entries: raw.entries.map((e) => ({ ...e, note: null })),
    reversals: raw.reversals.map((r) => ({ ...r, reason: '' })),
    closings: raw.closings.map((c) => ({ ...c, note: null })),
    followUps: raw.followUps.map((f) => ({ ...f, note: null })),
    lender: raw.lender && { ...raw.lender, business: null, phone: null, address: null, licence_no: null },
  }
  return {
    book: buildBook(safe, today ?? todayThere()),
    hide: (text: string) => replace(toldApart.reduce((left, [code, name]) => left.replaceAll(name, code), text)),
    show: (text: string) => text.replace(/\b[PB]\d+(?:\/[PB]\d+)*\b/g, (codes) => [...new Set(codes.split('/').map((code) => shown.get(code) ?? code))].join('/')),
  }
}
