import { expect, it } from 'vitest'
import { toIcs, type CalendarEvent } from './ics'

const now = new Date('2026-12-30T06:05:04.321Z')
const event = (more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: 'l1-whatVaddi-2027-01-15', date: '2027-01-15', title: 'Collect ₹2,000 from Ravi', detail: 'Loan 1: Vaddi', ...more })
/** Reads a file back the way RFC 5545 says a calendar must: unfold the lines, then undo the escapes. */
function read(file: string) {
  const lines = file.replaceAll('\r\n ', '').split('\r\n')
  const all = (name: string) => lines.filter((line) => line.startsWith(`${name}:`)).map((line) => line.slice(name.length + 1).replace(/\\([\\;,nN])/g, (_, c: string) => (/n/i.test(c) ? '\n' : c)))
  return { lines, all }
}

it('writes a whole-day event with a reminder the evening before', () => {
  expect(toIcs([event()], now)).toBe([
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vaddi//Dues//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', 'UID:l1-whatVaddi-2027-01-15', 'DTSTAMP:20261230T060504Z', 'DTSTART;VALUE=DATE:20270115',
    'SUMMARY:Collect ₹2\\,000 from Ravi', 'DESCRIPTION:Loan 1: Vaddi', 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Collect ₹2\\,000 from Ravi', 'TRIGGER:-PT6H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n'))
})

it('keeps long Telugu and Hindi text whole, in lines of at most 75 octets', () => {
  const title = 'శ్రీ వెంకటేశ్వర గోల్డ్ ఫైనాన్స్ కు ₹8,750 కట్టాలి; लक्ष्मी देवी से ₹4,000 लेना है, 👍🏽 \\ and a "quote": '.repeat(3)
  const file = toIcs([event({ title })], now)
  for (const line of file.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  expect(new TextDecoder('utf-8', { fatal: true }).decode(new TextEncoder().encode(file))).toBe(file) // no letter was cut in two
  expect(read(file).all('SUMMARY')).toEqual([title])
})

it('lets no name break out of its line', () => {
  const file = toIcs([event({ title: 'Ravi\r\nBEGIN:VEVENT\nUID:evil\r\u0000\u0007' })], now)
  expect(file.replaceAll('\r\n', '')).not.toMatch(/[\r\n\u0000-\u001f]/)
  const { lines, all } = read(file)
  expect(all('SUMMARY')).toEqual(['Ravi\nBEGIN:VEVENT\nUID:evil\n  '])
  expect(all('UID')).toEqual(['l1-whatVaddi-2027-01-15'])
  // Every part that opens is closed, in order.
  const open: string[] = []
  for (const line of lines) {
    if (line.startsWith('BEGIN:')) open.push(line.slice(6))
    if (line.startsWith('END:')) expect(open.pop()).toBe(line.slice(4))
  }
  expect(open).toEqual([])
})
