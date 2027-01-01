import { expect, it } from 'vitest'
import { soundOf, withoutNames } from './hidden-names'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'

const named = (...names: string[]) => withoutNames(rawBook({ borrowers: names.map((name, i) => person(String(i), { name: name.toLowerCase() })) }), '2026-03-15')

it.each([
  ['Lakshmi', 'Laxmi', 'లక్ష్మి', 'लक्ष्मी'], ['Sita', 'Seetha', 'సీత', 'सीता'], ['Ravi', 'రవి', 'रवि'], ['Rao', 'రావు'], ['Suresh', 'సురేష్', 'सुरेश'],
  ['Venkat', 'Venkata', 'వెంకట్'], ['Krishna', 'కృష్ణ', 'कृष्ण'], ['Srinivas', 'Sreenivas', 'శ్రీనివాస్'], ['Fatima', 'ఫాతిమా', 'फ़ातिमा'], ['Jyothi', 'Jyoti', 'జ్యోతి'], ['Reddy', 'రెడ్డి'],
])('hears %s the same however it is spelled', (...spellings) => expect(new Set(spellings.map(soundOf)).size, spellings.map(soundOf).join()).toBe(1))
it('keeps different names apart', () => {
  const names = ['Ravi', 'Rahman', 'Raman', 'Ramu', 'Rama', 'Rani', 'Reva', 'Sita', 'Sunita', 'Anita', 'Kumar', 'Kamal']
  expect(new Set(names.map(soundOf)).size).toBe(names.length)
})

it('replaces a name in any letter case, with initials, and after a comma', () => {
  const { hide } = named('Ravi Kumar', 'Lakshmi Devi', 'K V Rao')
  expect(hide('How much does ravi owe? And RAVI KUMAR, Lakshmi’s and K. V. Rao?')).toBe('How much does P1 owe? And P1, P2’s and P3?')
  expect(hide('Kumar paid 5,000')).toBe('P1 paid 5,000')
})
it('says whose a shared name could be, and settles it with the rest of the name', () => {
  const { hide } = named('Ravi Kumar', 'Ravi Teja', 'Anil Kumar')
  expect(hide('Has Ravi paid?')).toBe('Has P1/P2 paid?')
  expect(hide('Has Ravi Teja paid? And Anil Kumar?')).toBe('Has P2 paid? And P3?')
})
it('finds a name written in another script, with what Telugu and Hindi add to it', () => {
  const { hide } = named('Ravi', 'Lakshmi', 'Suresh', 'Mary', 'రాముడు')
  expect(hide('రవికి 5000 ఇచ్చాను')).toBe('P1కి 5000 ఇచ్చాను')
  expect(hide('లక్ష్మిగారు ఎంత ఇవ్వాలి? సురేషు? మేరీ?')).toBe('P2గారు ఎంత ఇవ్వాలి? P3? P4?')
  expect(hide('రాముడికి ఎంత?')).toBe('P5కి ఎంత?')
  expect(hide('रवि ने कितना दिया? सुरेश ने?')).toBe('P1 ने कितना दिया? P3 ने?')
  expect(hide('raviki entha ichanu? laxmi garu?')).toBe('P1ki entha ichanu? P2 garu?')
})
it('leaves ordinary words alone, also when they sound like a name or sit inside one', () => {
  const { hide } = named('Neela', 'Mani', 'Ravali', 'Raja', 'Ram', 'Anita', 'Lata', 'Will', 'May')
  for (const fine of [
    'How many months until I come to zero?', 'Which program is late?', 'ఈ నెల నాకు ఎంత వడ్డీ రావాలి?', 'ఈ రోజు ఎంత?', 'ee nela naku entha vaddi ravali',
    'When will I be free of the bank?', 'May I lend 1,00,000 more?', 'ravivaram', 'రవివారం', 'इस महीने कितना ब्याज आएगा?',
  ]) expect(hide(fine)).toBe(fine)
  expect(hide('Has Will paid? What about May and Mani?')).toBe('Has P8 paid? What about P9 and P2?')
})
it('replaces a place with the people who live there', () => {
  const { hide } = withoutNames(rawBook({ borrowers: [person('Ravi', { place: 'Guntur' }), person('Mary', { place: 'Station Road' }), person('Imran', { place: 'guntur' })] }), '2026-03-15')
  expect(hide('Who in Guntur has not paid?')).toBe('Who in P1/P3 has not paid?')
  expect(hide('గుంటూరులో ఎవరు?')).toBe('P1/P3లో ఎవరు?')
  expect(hide('Near Station Road? Which road?')).toBe('Near P2? Which road?')
})
it('puts names back, and tells two people or two loans with one name apart', () => {
  const { hide, show } = withoutNames(rawBook({
    borrowers: [person('a', { name: 'ravi kumar', place: 'Market Street' }), person('b', { name: 'ravi kumar' }), person('c', { name: 'మేరీ' })],
    loans: [lentRow('l1', 'a'), lentRow('l2', 'b', { number: 7 })],
    bankLoans: [bankRow('g'), bankRow('h', { principal_paise: 2_00_000_00 }), bankRow('i', { bank_name: 'Uncle Suresh' })],
  }), '2026-03-15')
  const answer = 'P1 owes ₹4,000 and P2కి ₹2,000. P3, B1, B2 and B3 are fine. P1/P2, P99.'
  const seen = show(answer)
  expect(seen).toBe('Ravi Kumar (Market Street) owes ₹4,000 and Ravi Kumar (#7)కి ₹2,000. మేరీ, Gold Bank (₹1,00,000), Gold Bank (₹2,00,000) and Uncle Suresh are fine. Ravi Kumar (Market Street)/Ravi Kumar (#7), P99.')
  // Asked again as part of the same chat, all of it becomes codes once more.
  expect(hide(seen)).toBe(answer)
})
it('leaves nothing personal in the book it hands over', () => {
  const secrets = ['ravi', 'guntur', '98480', 'gold chain', 'suresh', 'call his brother', 'uncle', 'wrong person', 'my business']
  const { book } = withoutNames(rawBook({
    borrowers: [person('b1', { name: 'ravi', place: 'Guntur', phone: '9848012345', notes: 'call his brother' })],
    loans: [lentRow('l1', 'b1', { notes: 'call his brother', pledged: 'Gold chain', guarantor: 'Suresh' })],
    bankLoans: [bankRow('g', { bank_name: 'Uncle Suresh', notes: 'call his brother' })],
    entries: [entry('e1', { loan_id: 'l1' }, 'interest', 100, '2026-02-15', { note: 'call his brother' })],
    reversals: [{ entry_id: 'e1', reason: 'wrong person' }],
    deleted: [{ id: 'l9', side: 'lent', name: 'ravi', number: 9, principal_paise: 100, start_date: '2026-01-01', deleted_at: '2026-02-01T00:00:00Z' }],
    account: { phone: '919848012345', admin: 3 },
    lender: { owner_id: 'me', country: 'IN', time_zone: 'Asia/Kolkata', broken_month: 'days', business: 'My Business', phone: '9848012345', address: 'Guntur', licence_no: '98480', licence_until: null, most_vaddi: null, updated_at: '' },
  }), '2026-03-15')
  const all = JSON.stringify(book).toLowerCase()
  for (const secret of secrets) expect(all, secret).not.toContain(secret)
})
