/** A PIN on this device. It hides the book from someone who holds the unlocked phone; it does not encrypt what the device keeps. */
const KEPT = 'vaddi.lock'
const ROUNDS = 600_000 // so that trying every PIN against a copied hash takes long
/** How many minutes away from the app before the PIN is asked for again. */
export const waits = ['0', '2', '15'] as const

export type Lock = {
  owner: string // when a session ends the PIN stays, but only for the person who chose it
  salt: string
  hash: string // never the PIN itself
  after: (typeof waits)[number]
  tries: number // wrong ones in a row
  until: number // no try before this moment
  finger?: boolean // the phone app may ask for a fingerprint or face first
}

export function lockOf(owner: string): Lock | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Lock | null
    return kept?.owner === owner ? kept : null
  } catch {
    return null
  }
}
export const keepLock = (lock: Lock) => localStorage.setItem(KEPT, JSON.stringify(lock))
export const forgetLock = () => localStorage.removeItem(KEPT)

async function hashOf(pin: string, salt: string) {
  const text = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', text.encode(pin), 'PBKDF2', false, ['deriveBits'])
  return String(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salt), iterations: ROUNDS }, key, 256)))
}

/** The lock for a new PIN. What was chosen for an earlier one stays. */
export async function newLock(owner: string, pin: string, earlier: Lock | null): Promise<Lock> {
  const salt = crypto.randomUUID()
  return { after: '2', ...earlier, owner, salt, hash: await hashOf(pin, salt), tries: 0, until: 0 }
}

/** The wait after this many wrong tries in a row, in milliseconds: 30 seconds from the fifth on, doubling, and never more than an hour. */
export const pauseAfter = (tries: number) => (tries < 5 ? 0 : Math.min(30_000 * 2 ** (tries - 5), 3_600_000))
/** What is left of that wait. A changed clock cannot make it longer than it was. */
export const waitLeft = ({ tries, until }: Lock) => Math.min(Math.max(until - Date.now(), 0), pauseAfter(tries))

/** Whether this is the PIN. The try counts before it is checked, so closing the app does not give a free one. */
export async function isPin(owner: string, pin: string) {
  const lock = lockOf(owner)
  if (!lock || waitLeft(lock)) return false
  const tries = lock.tries + 1
  keepLock({ ...lock, tries, until: Date.now() + pauseAfter(tries) })
  if (await hashOf(pin, lock.salt) !== lock.hash) return false
  keepLock({ ...lock, tries: 0, until: 0 })
  return true
}
