'use client'
import Link from 'next/link'
import { Brand, Engraving } from '@/components/brand'
import { Language, PublicLinks, usePageLanguage } from '@/components/shell'
import { Opener, TextBlocks } from '@/components/text-blocks'
import { useI18n } from '@/i18n'
import { documents, fill, type DocumentName } from '@/i18n/documents'
import { TERMS_VERSION } from '@/lib/terms'

/** Who runs this copy of the app. Set where it is deployed; until then the pages say plainly that it is missing. */
const operator = { operator: process.env.OPERATOR_NAME, address: process.env.OPERATOR_ADDRESS, email: process.env.SUPPORT_EMAIL }

/** A page anyone can read, with or without an account. */
export function PublicPage({ name }: { name: DocumentName }) {
  const { t, lang, day } = useI18n()
  usePageLanguage()
  const { title, intro, parts } = documents[lang][name]
  const facts = Object.fromEntries(Object.entries(operator).map(([key, value]) => [key, value || t('notFilledIn')]))
  const words = (text: string) => fill(lang, text, facts)
  const contents = (
    <ol className="grid gap-0.5">
      {parts.map(([id, heading]) => <li key={id}><a href={`#${id}`} className="link inline-flex min-h-9 items-center text-ink-soft no-underline hover:text-ink hover:underline">{words(heading)}</a></li>)}
    </ol>
  )
  return (
    <div className="min-h-dvh">
      <header className="vault relative overflow-hidden bg-vault text-white print:bg-transparent print:text-black">
        <Engraving className="absolute -top-44 -right-72 w-[34rem] text-gold/25 sm:-top-40 sm:-right-52 sm:text-gold/40 print:hidden" />
        <div className="relative mx-auto grid max-w-5xl gap-8 px-5 pt-6 pb-10 sm:px-8 sm:pb-14">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link href="/" className="rounded-control" aria-label={t('openTheApp')}><Brand /></Link>
            <div className="text-ink print:hidden"><Language /></div>
          </div>
          <div className="max-w-2xl">
            <h1 className="text-3xl leading-tight font-semibold sm:text-4xl sm:leading-tight">{words(title)}</h1>
            <p className="mt-4 text-lg leading-relaxed text-white/80 print:text-black">{words(intro)}</p>
            {(name === 'privacy' || name === 'terms') && <p className="mt-4 text-sm text-white/80 print:text-black">{t('lastChanged', { date: day(TERMS_VERSION) })}</p>}
          </div>
        </div>
      </header>
      <div className="@container mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
        {Object.values(operator).some((fact) => !fact) && <p role="note" className="mb-8 rounded-control bg-late-tint px-4 py-3 font-medium text-late">{t('operatorMissing')}</p>}
        <div className="grid gap-8 @3xl:grid-cols-[15rem_minmax(0,1fr)] @3xl:gap-14">
          <nav aria-label={t('onThisPage')} className="hidden self-start text-sm @3xl:sticky @3xl:top-8 @3xl:block print:hidden">
            <p className="mb-2 font-semibold">{t('onThisPage')}</p>
            {contents}
          </nav>
          <details className="group panel py-3 sm:py-4 @3xl:hidden print:hidden">
            <Opener>{t('onThisPage')}</Opener>
            <div className="mt-3">{contents}</div>
          </details>
          <main className="grid max-w-[68ch] gap-10 leading-relaxed">
            {parts.map(([id, heading, text]) => (
              <section key={id} id={id} className="grid scroll-mt-8 gap-4">
                <h2 className="text-xl font-semibold sm:text-2xl">{words(heading)}</h2>
                <TextBlocks text={words(text)} email={operator.email} />
              </section>
            ))}
          </main>
        </div>
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-4 print:hidden">
          <PublicLinks />
          <Link href="/" className="link inline-flex min-h-11 items-center text-sm">{t('openTheApp')}</Link>
        </footer>
      </div>
    </div>
  )
}
