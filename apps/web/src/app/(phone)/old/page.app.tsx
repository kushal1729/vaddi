import { languages, translate, type Lang } from '@/i18n/all'

/** Android opens this instead of the app when its WebView is too old, so it has to read well without scripts or styles. */
export default function Old() {
  return <main className="grid min-h-dvh content-center gap-6 p-6 leading-relaxed">{(Object.keys(languages) as Lang[]).map((lang) => <p key={lang} lang={lang}>{translate(lang, 'oldPhone')}</p>)}</main>
}
