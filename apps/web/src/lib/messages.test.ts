import { expect, it } from 'vitest'
import { languages, type Lang } from '@/i18n/all'
import { alertsOf, toCollect, type Alert } from './alerts'
import { buildBook, type Raw } from './book'
import { daySummary, isDecentHour, reason, receipt, reminder } from './messages'
import { bankRow, entry, lentRow, person, rawBook } from './sample-book'

const raw = (): Raw => rawBook({
  borrowers: [person('a', { name: 'ravi' }), person('b', { name: 'lakshmi' })],
  loans: [lentRow('l1', 'a', { number: 7 }), lentRow('l2', 'b', { number: 8 })],
})
const langs = Object.keys(languages) as Lang[]
const each = (say: (lang: Lang) => string) => langs.map(say)

it('writes a reminder that turns softer, never harder, in each language', () => {
  const at = (today: string) => each((lang) => reminder(lang, buildBook(raw(), today).lent[0]!, today, 'Sri Finance'))
  expect(at('2026-02-12')).toEqual([
    'Hello Ravi. A small reminder: interest of ₹2,000 for your loan of ₹1,00,000 (loan 7) is due on 15 Feb 2026. Thank you.\nSri Finance',
    'నమస్తే Ravi గారు. మీ ₹1,00,000 అప్పు (నం. 7) మీద ₹2,000 వడ్డీ 15, ఫిబ్ర 2026 న కట్టాల్సి ఉంది. గుర్తు చేయడానికే ఈ మెసేజ్. ధన్యవాదాలు.\nSri Finance',
    'नमस्ते Ravi जी। आपके ₹1,00,000 के उधार (नं. 7) पर ₹2,000 ब्याज 15 फ़र॰ 2026 को देना है। बस याद दिलाने के लिए लिखा है। धन्यवाद।\nSri Finance',
  ])
  const [en, te, hi] = at('2026-03-10')
  expect(en).toContain('I have not yet received interest of ₹2,000 for your loan of ₹1,00,000 (loan 7), due since 15 Feb 2026. Please pay it when you can.')
  expect(te).toContain('దయచేసి చెల్లించండి')
  expect(hi).toContain('कृपया चुका दें')
  const [long, , longHi] = at('2026-04-20')
  expect(long).toContain('interest of ₹6,000 for your loan')
  expect(long).toContain('we will find a way together')
  expect(longHi).toContain('मिलकर कोई रास्ता')
  // It is about this loan only: no other borrower, no other loan, and no words of pressure.
  for (const text of [...at('2026-02-12'), ...at('2026-03-10'), ...at('2026-04-20')]) expect(text).not.toMatch(/Lakshmi|loan 8|నం\. 8|नं\. 8|police|court|legal|last warning|must/i)
})

it('has a reminder to send for every loan on the list, and none for one that owes nothing', () => {
  const r = raw()
  r.loans[0]!.ends_on = '2026-02-14'
  const book = buildBook(r, '2026-02-20')
  expect(reminder('en', book.lent[0]!, book.today, '')).toBe('Hello Ravi. I have not yet received interest of ₹2,000 and principal of ₹1,00,000 for your loan of ₹1,00,000 (loan 7), due since 14 Feb 2026. Please pay it when you can. If you have already paid, please let me know. Thank you.')
  const early = buildBook(raw(), '2026-01-20')
  expect(reminder('en', early.lent[0]!, early.today, 'me')).toBe('')
})

it('says in words why a loan is on the list', () => {
  const r = raw()
  const say = (today: string, ...promises: [made: string, on: string][]) => {
    r.followUps = promises.map(([made, on], i) => ({ id: `p${i}`, owner_id: 'me', loan_id: 'l1', kind: 'promise', promised_on: on, note: null, created_at: `${made}T06:00:00Z` }))
    const book = buildBook(r, today)
    return each((lang) => reason(lang, toCollect(book).find((row) => row.loan.id === 'l1')!, book.today))
  }
  expect(say('2026-04-01', ['2026-03-01', '2026-03-12'])).toEqual([
    '45 days late, promised 12 Mar 2026 and did not pay',
    '45 రోజులు ఆలస్యం, 12, మార్చి 2026 న ఇస్తామని ఇవ్వలేదు',
    '45 दिन की देरी, 12 मार्च 2026 को देने का वादा किया था, दिया नहीं',
  ])
  expect(say('2026-04-01', ['2026-03-01', '2026-03-12'], ['2026-03-14', '2026-03-20'])[0]).toBe('45 days late, promised 2 times and did not pay, the last for 20 Mar 2026')
  expect(say('2026-02-16', ['2026-02-16', '2026-02-18'])[0]).toBe('1 day late, promised to pay on 18 Feb 2026')
  expect(say('2026-02-15')[0]).toBe('Due today')
  expect(say('2026-02-10')[0]).toBe('Due 15 Feb 2026')
})

it('writes a receipt with what came in, what it covers and what is left', () => {
  const r = raw()
  r.entries = [entry('e1', { loan_id: 'l1' }, 'interest', 2_000_00, '2026-02-15', { payment_id: 'p1' }), entry('e2', { loan_id: 'l1' }, 'principal', 10_000_00, '2026-02-15', { payment_id: 'p1' })]
  r.lender = { owner_id: 'me', country: 'IN', time_zone: 'Asia/Kolkata', broken_month: 'days', business: 'Sri Finance', phone: '9000000000', address: 'Main Road\nGuntur', licence_no: 'L-12', licence_until: null, most_vaddi: null, updated_at: '' }
  const write = (today: string, r: Raw) => {
    const book = buildBook(r, today)
    const loan = book.lent.find((loan) => loan.id === 'l1')!
    return each((lang) => receipt(lang, loan, loan.lines.find((line) => line.id === 'p1')!, book.lender, 'Owner'))
  }
  const [en, te, hi] = write('2026-02-20', r)
  expect(en).toBe('Receipt\nReceived ₹12,000 from Ravi on 15 Feb 2026.\nIt covers interest of ₹2,000 and principal of ₹10,000 for your loan of ₹1,00,000 (loan 7).\nPrincipal left: ₹90,000. Interest due now: ₹0.\nThank you.\nSri Finance\n9000000000\nMain Road\nGuntur\nLicence L-12')
  for (const text of [te, hi]) for (const part of ['₹12,000', '₹2,000', '₹10,000', '₹1,00,000', '₹90,000', 'Sri Finance', 'L-12']) expect(text).toContain(part)
  r.lender = null
  r.entries.push(entry('e3', { loan_id: 'l1' }, 'principal', 90_000_00, '2026-02-15', { payment_id: 'p2' }))
  expect(write('2026-02-15', r)[0]).toMatch(/Nothing is left to pay on this loan\.\nThank you\.\nOwner$/)
  // Repaid ten days into a month: those days are still owed.
  r.entries[2]!.paid_on = '2026-02-25'
  expect(write('2026-02-25', r)[0]).toContain('Principal left: ₹0. Interest due now: ₹600.')
})

it('knows the hours when people are not asked for money, where the lender is', () => {
  const at = (time: string, zone?: string) => isDecentHour(zone, Date.parse(`2026-03-10T${time}Z`))
  expect([at('02:29', 'Asia/Kolkata'), at('02:30', 'Asia/Kolkata'), at('13:29', 'Asia/Kolkata'), at('13:30', 'Asia/Kolkata')]).toEqual([false, true, true, false])
  expect(at('13:30', 'Europe/London')).toBe(true)
  expect(at('18:40', 'Asia/Kolkata')).toBe(false) // ten past midnight
  expect(typeof at('12:00', 'Not/AZone')).toBe('boolean')
})

it('sums up the day in one line for a locked screen, without a name', () => {
  const r = raw()
  r.bankLoans = [bankRow('gold', { bank_name: 'City Bank', start_date: '2026-02-22', first_due_on: '2026-03-22', ends_on: '2027-02-22' })]
  const at = (today: string, lang: Lang = 'en') => daySummary(lang, alertsOf(buildBook(r, today)), today)
  expect(at('2026-03-20')).toEqual({ body: '2 to collect, ₹8,000. 1 to pay, ₹875.', url: '/collect' })
  expect(at('2026-02-10')).toBeNull()
  for (const lang of langs) expect(at('2026-03-20', lang)!.body).not.toMatch(/Ravi|Lakshmi|City Bank/i)
  const about = (what: Alert['what'], side: Alert['side'], date: string, amount = 0): Alert => ({ key: what + date, what, side, id: what, date, amount })
  // One loan with vaddi and principal late is one visit; the promise it broke is not one more.
  expect(daySummary('en', [about('whatVaddi', 'lent', '2026-03-01', 100_00), { ...about('whatPrincipalBack', 'lent', '2026-03-01', 900_00), id: 'whatVaddi' }, about('promise', 'lent', '2026-03-05')], '2026-03-10')!.body).toBe('1 to collect, ₹1,000.')
  expect(daySummary('en', [about('whatInterest', 'owe', '2026-03-13', 50_00)], '2026-03-10')).toEqual({ body: '1 to pay, ₹50.', url: '/owe' })
  // A date that is weeks away is mentioned on a few days, not every day.
  const note = [about('note', 'lent', '2026-04-09')]
  expect(daySummary('en', note, '2026-03-10')).toEqual({ body: 'Dates coming up: 1.', url: '/' })
  expect(daySummary('en', note, '2026-03-11')).toBeNull()
})
