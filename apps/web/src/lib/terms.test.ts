import { expect, it } from 'vitest'
import { aiVersion, mayAsk } from './terms'

it('sends a question only to a company agreed to since the last no', () => {
  const yes = (provider: string) => ({ version: aiVersion(provider), given: true })
  const no = { version: aiVersion('groq'), given: false }
  expect(mayAsk([], 'groq')).toBe(false)
  expect(mayAsk([yes('claude'), yes('groq')], 'groq')).toBe(true)
  expect(mayAsk([yes('claude')], 'groq')).toBe(false)
  expect(mayAsk([no, yes('groq')], 'groq')).toBe(false)
  expect(mayAsk([yes('claude'), no, yes('groq')], 'groq')).toBe(false)
  expect(mayAsk([{ version: '2020-01-01 groq', given: true }], 'groq')).toBe(false) // it has changed since
  expect(aiVersion('chatgpt').length).toBeLessThanOrEqual(20) // the column's limit
})
