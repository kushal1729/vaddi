import { expect, it } from 'vitest'
import { all, parts, type Key, type Lang } from './all'
import { en } from './en'

const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

it.each(['te', 'hi'] as Lang[])('%s keeps every value the English text shows', (lang) => {
  expect(Object.keys(all[lang]).sort()).toEqual(Object.keys(all.en).sort())
  for (const key of Object.keys(all.en) as Key[]) {
    expect(all[lang][key].trim(), key).not.toBe('')
    expect(slots(all[lang][key]), key).toEqual(slots(all.en[key]))
  }
})

it('has each word once, so no file quietly replaces another’s', () => {
  const keys = [en, ...Object.values(parts).map((part) => part.en)].flatMap((words) => Object.keys(words))
  expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([])
})
