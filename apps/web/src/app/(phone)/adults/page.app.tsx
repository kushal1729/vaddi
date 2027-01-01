'use client'
import { Cover } from '@/components/app-lock'
import { usePageLanguage } from '@/components/shell'
import { useI18n } from '@/i18n'

/** All that someone sees whom the app store calls a child: see src/lib/phone.ts. */
export default function Adults() {
  const { t } = useI18n()
  usePageLanguage()
  return <Cover><h1 className="text-2xl leading-tight font-semibold">{t('adultsTitle')}</h1><p className="leading-relaxed">{t('adultsText')}</p></Cover>
}
