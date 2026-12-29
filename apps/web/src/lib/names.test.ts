import { expect, it } from 'vitest'
import { showName, tidyName } from './names'

it('stores names in lower case with single spaces', () => {
  expect(tidyName('  RAVI \u202E  Kumar\t')).toBe('ravi kumar')
  expect(tidyName('రవి   కుమార్')).toBe('రవి కుమార్')
  expect(tidyName('क्\u200Dष')).toBe('क्\u200Dष') // the joiner changes how it is written
  expect(tidyName(' \u200B ')).toBe('')
})

it('shows them with capitals', () => {
  for (const [stored, shown] of [['ravi kumar', 'Ravi Kumar'], ['kv rao', 'KV Rao'], ['k.v. rao', 'K.V. Rao'], ['smt lakshmi', 'Smt Lakshmi'], ["d'souza", "D'Souza"], ['రవి కుమార్', 'రవి కుమార్'], ['ch. srinivas', 'Ch. Srinivas']] as const) expect(showName(stored)).toBe(shown)
})
