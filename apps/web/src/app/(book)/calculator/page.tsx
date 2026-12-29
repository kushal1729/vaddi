'use client'
import { Heading } from '@/components/parts'
import { useI18n } from '@/i18n'

export default function Calculator() {
  const { t } = useI18n()
  return <Heading title={t('calculator')} />
}
