/** One thing on one day. The same thing keeps its id, so a newer file updates it in the calendar instead of adding it again. */
export type CalendarEvent = { id: string; date: string; title: string; detail: string }

const text = (value: string) => value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').replace(/[\\;,]/g, '\\$&').replaceAll('\n', '\\n')

/** A line holds 75 octets at most and goes on after a space. Telugu and Hindi letters take three octets and are never cut. */
function fold(line: string) {
  const parts = ['']
  let size = 0
  for (const letter of line) {
    const octets = new TextEncoder().encode(letter).length
    if (size + octets > 75) {
      parts.push(' ')
      size = 1
    }
    parts[parts.length - 1] += letter
    size += octets
  }
  return parts.join('\r\n')
}

/** A calendar file (RFC 5545): whole-day events that leave the day free, each with a reminder at six the evening before. */
export function toIcs(events: CalendarEvent[], now: Date) {
  const plain = (iso: string) => iso.replace(/[-:]|\.\d+/g, '')
  const lines = events.flatMap(({ id, date, title, detail }) => [
    'BEGIN:VEVENT', `UID:${id}`, `DTSTAMP:${plain(now.toISOString())}`, `DTSTART;VALUE=DATE:${plain(date)}`,
    `SUMMARY:${text(title)}`, `DESCRIPTION:${text(detail)}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(title)}`, 'TRIGGER:-PT6H', 'END:VALARM',
    'END:VEVENT',
  ])
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vaddi//Dues//EN', 'CALSCALE:GREGORIAN', ...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
