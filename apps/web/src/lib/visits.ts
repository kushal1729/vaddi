import type { Lang } from '@/i18n'
import { backend } from './backend'
import { inApp } from './native'

let counted = ''
/** Counts that this person opened the app today, once after each start. Nothing is kept on the device for it. */
export async function countVisit(owner: string, day: string, language: Lang) {
  const visit = `${owner} ${day}`
  if (counted === visit) return
  counted = visit
  const app = !inApp ? 'web' : (await import('./phone')).android ? 'android' : 'iphone'
  const { error } = await backend().rpc('was_here', { app, language, version: process.env.APP_VERSION! })
  if (error) counted = '' // tried again when the book is next read
}
