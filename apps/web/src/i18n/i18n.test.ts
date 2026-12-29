import { expect, it } from 'vitest'
import { en, type Messages } from './en'
import { hi } from './hi'
import { te } from './te'

const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

it.each([['te', te], ['hi', hi]] as [string, Messages][])('%s keeps every value the English text shows', (_, messages) => {
  for (const key of Object.keys(en) as (keyof Messages)[]) {
    expect(messages[key].trim(), key).not.toBe('')
    expect(slots(messages[key]), key).toEqual(slots(en[key]))
  }
})
