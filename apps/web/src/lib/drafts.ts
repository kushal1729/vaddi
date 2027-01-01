import { addMonths } from '@vaddi/engine'
import { addDays } from './alerts'
import type { Book } from './book'
import { numbersIn } from './calculator'
import { formatPaise } from './money'
import { isDate, readArgs, type Tool } from './tools'

/** A payment as an AI understood it. It is only shown: the person picks the loan if there are several, checks it, and saves it. */
export type PaymentDraft = {
  side: 'lent' | 'owe'
  loans: string[] // every running loan it could be for
  amount?: number // in paise. 0: an amount was given that is not in what the person said, so they type it
  towards?: 'interest' | 'principal' | 'both'
  date: string
  mode?: string
}

export const draftTool: Pick<Tool, 'name' | 'description' | 'params' | 'required'> = {
  name: 'draft_payment',
  description: 'Prepares a payment for the person to check and save, when they say that money was received or paid. Once for each payment.',
  params: {
    who: { type: 'string', description: 'Code of the person who paid, or of the bank that was paid, exactly as it was said' },
    amount: { type: 'number', description: 'As said. Leave out if none was said', minimum: 0.01, maximum: 1e10 },
    amount_words: { type: 'string', description: 'The words of the amount, if it was not said in digits' },
    date: { type: 'string', description: 'YYYY-MM-DD, if a date was said' },
  },
  required: ['who'],
}

/** Whole words. One that ends in * may take any ending, as words do in Telugu. */
const words = (...list: string[]) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${list.join('|').replaceAll('*', '[\\p{L}\\p{M}]*')})(?![\\p{L}\\p{M}])`, 'iu')
const days = [
  words('today', 'aaj', 'ee ?roju', 'ivala', 'ఈ ?రోజు*', 'ఇవాళ*', 'आज'),
  words('yesterday', 'kal', 'ninna', 'నిన్న*', 'कल'),
  words('day before yesterday', 'parson', 'monna', 'మొన్న*', 'परसों'),
]
const interest = words('interest', 'vaddi', 'byaj', 'vyaj', 'వడ్డీ*', 'వడ్డి*', 'ब्याज', 'सूद'), principal = words('principal', 'asal', 'asalu', 'mool', 'అసలు*', 'ప్రిన్సిపల్*', 'मूल', 'मूलधन', 'असल')
const ways: [string, RegExp][] = [
  ['upi', words('upi', 'phone ?pe', 'google ?pay', 'g ?pay', 'paytm', 'యూపీఐ*', 'ఫోన్ ?పే*', 'గూగుల్ ?పే*', 'यूपीआई', 'फ़ोन ?पे', 'फोन ?पे', 'गूगल ?पे')],
  ['cheque', words('cheque', 'by check', 'చెక్కు*', 'చెక్*', 'चेक')],
  ['bank', words('bank transfer', 'transfer', 'neft', 'imps', 'rtgs', 'బ్యాంక్ ట్రాన్స్ఫర్*', 'ट्रांसफ़र', 'ट्रांसफर')],
  ['cash', words('cash', 'nagadu', 'nakad', 'నగదు*', 'క్యాష్*', 'नकद', 'नक़द', 'कैश')],
]
/** What the words themselves say. An AI guesses at these when nothing was said, so it is not asked. */
function saidIn(sentence: string, today: string) {
  const ago = /(\d+) (?:days? ago|రోజుల క్రితం|दिन पहले)/iu.exec(sentence)
  const back = ago ? Number(ago[1]) : days.findLastIndex((day) => day.test(sentence))
  const [forInterest, forPrincipal] = [interest, principal].map((said) => said.test(sentence))
  return {
    date: back >= 0 && back < 3650 ? addDays(today, -back) : undefined,
    towards: forInterest && forPrincipal ? 'both' as const : forInterest ? 'interest' as const : forPrincipal ? 'principal' as const : undefined,
    mode: ways.find(([, said]) => said.test(sentence))?.[0],
  }
}

const plain = (text: string) => text.normalize().toLowerCase().replace(/\s+/g, ' ').trim()
/** Checks a draft against the book and the sentence it came from. `book` is the one without names. */
export function draftPayment(book: Book, input: unknown, sentence: string): { draft?: PaymentDraft; result: object } {
  let args
  try { args = readArgs(draftTool, input) } catch (e) { return { result: { error: (e as Error).message } } }
  const codes = String(args.who).split(/[^PB\d]+/)
  const lent = book.lent.filter((l) => !l.settled && codes.includes(l.borrower.name))
  const bank = lent.length ? [] : book.bank.filter((b) => !b.settled && codes.includes(b.bank_name))
  if (!lent.length && !bank.length) return { result: { error: 'No running loan fits that name' } }

  const amount = args.amount as number | undefined, amountWords = plain(String(args.amount_words ?? ''))
  const wasSaid = amount !== undefined && (numbersIn(sentence).some(({ value }) => Math.abs(value - amount) < 0.005) || (amountWords !== '' && plain(sentence).includes(amountWords)))
  const { towards, mode, ...said } = saidIn(sentence, book.today)
  const date = said.date ?? String(args.date ?? book.today)
  const draft: PaymentDraft = {
    side: lent.length ? 'lent' : 'owe', loans: [...lent, ...bank].map((l) => l.id),
    ...(amount !== undefined && { amount: wasSaid ? Math.round(amount * 100) : 0 }),
    ...(towards && { towards }),
    ...(mode && { mode }),
    date: isDate(date) && date <= book.today && date > addMonths(book.today, -120) ? date : book.today,
  }
  return {
    draft,
    result: {
      shown_to_the_person: { who: args.who, amount: draft.amount ? formatPaise(draft.amount) : 'to be typed', on: draft.date, ...(lent.length > 1 ? { choose_between_loans: lent.map((l) => l.number) } : {}) },
      saved: false, tell_them: 'Check it below and save it',
    },
  }
}
