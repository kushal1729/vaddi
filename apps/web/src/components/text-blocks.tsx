import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

/** The line that opens a <details className="group">. */
export function Opener({ children }: { children: ReactNode }) {
  return (
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-semibold [&::-webkit-details-marker]:hidden">
      <span className="grow leading-snug">{children}</span>
      <ChevronDown aria-hidden size={20} className="shrink-0 text-ink-soft transition-transform group-open:rotate-180" />
    </summary>
  )
}

/** Text written the way src/i18n/documents describes: paragraphs, "- " and "1. " lists, and an address to write to. */
export function TextBlocks({ text, email }: { text: string; email?: string }) {
  const linked = (words: string) => (email ? words.split(email).flatMap((piece, i) => (i ? [<a key={i} className="link break-all" href={`mailto:${email}`}>{email}</a>, piece] : [piece])) : words)
  return text.split('\n\n').map((block, i) => {
    if (!/^(- |1\. )/.test(block)) return <p key={i} className="whitespace-pre-line">{linked(block)}</p>
    const List = block.startsWith('- ') ? 'ul' : 'ol'
    return (
      <List key={i} className={`grid gap-2.5 pl-5 marker:text-ink-soft ${List === 'ul' ? 'list-disc' : 'list-decimal'}`}>
        {block.split('\n').map((line) => {
          const [, label, rest] = /^(.{1,80}?): (.+)$/.exec(line.replace(/^(- |\d\. )/, '')) ?? [undefined, undefined, line.replace(/^(- |\d\. )/, '')]
          return <li key={line} className="pl-1">{label && <strong className="font-semibold">{label}{': '}</strong>}{linked(rest!)}</li>
        })}
      </List>
    )
  })
}
