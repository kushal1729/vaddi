import { expect, it } from 'vitest'
import { toCsv } from './csv'

it('keeps commas, quotes and scripts intact, and never lets a name run as a formula', () => {
  expect(toCsv([['రవి "Kumar", Sr', '=HYPERLINK("x")'], ['+91 98765', '4000.50']]))
    .toBe('\uFEFF"రవి ""Kumar"", Sr","\'=HYPERLINK(""x"")"\r\n"\'+91 98765","4000.50"\r\n')
})
