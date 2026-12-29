'use client'
import { useState, type FormEvent } from 'react'
import { Say, useI18n } from '@/i18n'

/** Runs a form's save once at a time and shows what went wrong. */
export function useSubmit(save: (form: FormData) => Promise<void>) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Say>()
  async function run(form: FormData) {
    if (busy) return
    setBusy(true)
    setFailure(undefined)
    try {
      await save(form)
    } catch (e) {
      if (!(e instanceof Say)) console.error(e)
      setFailure(e instanceof Say ? e : new Say('saveFailed'))
    } finally {
      setBusy(false)
    }
  }
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(new FormData(event.currentTarget))
  }
  return { busy, error: failure && t(failure.key, failure.values), onSubmit, run }
}
export const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim()
