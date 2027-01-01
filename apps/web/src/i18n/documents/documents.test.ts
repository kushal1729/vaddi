import { expect, it } from 'vitest'
import { all, type Lang } from '../all'
import { documents, fill, type DocumentName } from './index'

const facts = { operator: 'O', address: 'A', email: 'E' }
const names = Object.keys(documents.en) as DocumentName[]
/** What must be the same in every language: the parts, how each is built, and which facts and buttons it names. */
const shape = (lang: Lang, name: DocumentName) => documents[lang][name].parts.map(([id, , text]) => [
  id,
  text.split('\n\n').map((block) => block.split('\n').map((line) => /^(- |\d\. )?/.exec(line)![0])),
  (text.match(/\{\w+\}/g) ?? []).sort(),
])

it.each(['te', 'hi'] as Lang[])('%s says the same as the English pages, part by part', (lang) => {
  for (const name of names) expect(shape(lang, name), name).toEqual(shape('en', name))
})

it('names only facts and words that exist', () => {
  for (const lang of Object.keys(documents) as Lang[]) for (const name of names) {
    const { title, intro, parts } = documents[lang][name]
    for (const text of [title, intro, ...parts.flat()]) {
      for (const [, slot] of text.matchAll(/\{(\w+)\}/g)) expect(slot! in facts || slot! in all.en, `${lang} ${name}: ${slot}`).toBe(true)
      expect(fill(lang, text, facts)).not.toMatch(/[{}]|undefined/)
    }
  }
})
