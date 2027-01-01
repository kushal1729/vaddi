'use client'
import Link from 'next/link'
import { Brand } from '@/components/brand'
import { useI18n } from '@/i18n'

export default function NotFound() {
  const { t } = useI18n()
  return (
    <main className="grid min-h-dvh content-center justify-items-center gap-6 p-6 text-center">
      <Brand />
      <h1 className="text-2xl font-semibold">{t('noPage')}</h1>
      <Link href="/" className="button">{t('startBook')}</Link>
    </main>
  )
}
