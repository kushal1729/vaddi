import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { Database } from '@/db.types'
import type { Raw } from './book'

export type Db = ReturnType<typeof createClient<Database>>
let client: Db | undefined
/** Browser only: call it from an effect or an event handler. */
export function backend() {
  client ??= createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!)
  return client
}

/** A request that failed, with the server's status. 0 means there was no answer at all. */
export class Failed extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/** The whole book in one answer, all from the same moment. On the server, pass a client that acts as the signed-in user. */
export async function loadRaw(db = backend()): Promise<Raw> {
  const { data, error, status } = await db.rpc('my_book')
  if (error) throw new Failed(error.message, status)
  return data as unknown as Raw
}

/** Who last signed in on this device. It lets the book open without a connection; the server still decides who may read or write. */
export type Owner = { id: string; name: string; email: string }
const OWNER = 'vaddi.owner'
export function rememberedOwner(): Owner | null {
  try {
    return JSON.parse(localStorage.getItem(OWNER) ?? 'null')
  } catch {
    return null
  }
}
export function rememberOwner(owner: Owner | null) {
  if (owner) localStorage.setItem(OWNER, JSON.stringify(owner))
  else localStorage.removeItem(OWNER)
}
