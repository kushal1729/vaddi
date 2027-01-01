import type { Metadata } from 'next'
import { all } from '@/i18n/all'
import { PublicPage } from '../public-page'

export const metadata: Metadata = { title: `${all.en.privacyNotice} · ${all.en.appName}` }

export default function Page() {
  return <PublicPage name="privacy" />
}
