import { translate, type Key, type Lang, type Values } from '../all'
import { en } from './en'
import { hi } from './hi'
import { te } from './te'

/**
 * The public pages: privacy, terms, help and deleting an account. Only those pages load this file, because it is long.
 * In a text, a blank line starts a paragraph, and lines that begin with "- " or "1. " make a list. What stands before ": " in a list is shown in bold.
 * {names in braces} are facts about whoever runs the app, or the app's own words, so that a button is called the same here as on screen.
 */
export type Document = { title: string; intro: string; parts: [id: string, title: string, text: string][] }
export type Documents = Record<'privacy' | 'terms' | 'support' | 'delete-account', Document>
export type DocumentName = keyof Documents
export const documents: Record<Lang, Documents> = { en, te, hi }

export const fill = (lang: Lang, text: string, facts: Values) => text.replace(/\{(\w+)\}/g, (_, name: string) => String(facts[name] ?? translate(lang, name as Key)))
