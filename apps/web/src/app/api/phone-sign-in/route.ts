import { countries } from '@/lib/place'
import { accounts, answering, asServer, bodyOf, tryPassword } from '@/lib/server'

const codes = [...new Set(Object.values(countries).map(([, code]) => code))]

/**
 * Signing in with a phone number. The backend only knows emails, so this looks up whose number it is, tries the password there, and
 * gives the browser the email to sign in with. Until the password was right, nobody learns whether the number has an account.
 */
export const POST = answering(async (request) => {
  const { phone, password } = await bodyOf(request)
  const digits = typeof phone === 'string' && phone.length <= 40 ? phone.replace(/\D/g, '').replace(/^0+/, '') : ''
  const wrong = () => Response.json({}, { status: 401 })
  if (!/^\d{7,15}$/.test(digits) || typeof password !== 'string' || !password || password.length > 128) return wrong()
  const db = asServer()
  // The last digits are the same however the number is written, so writing it differently gives no more tries.
  // shortcut: a caller can make up the address in this header. The limit for each number holds all the same; once online, use the header Amplify itself sets.
  const from = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  for (const [who, most] of [[`number ${digits.slice(-7)}`, 10], ...(from ? [[`address ${from}`, 100] as const] : [])] as const) {
    const { data: may, error } = await db.rpc('may_try', { who, most })
    if (error) throw new Error(error.message)
    if (!may) return Response.json({}, { status: 429 })
  }
  // Written with its country code, or without.
  // shortcut: nobody checks that a number is its owner's, so five strangers could enter it first. They would then have to use their email.
  const { data: found, error } = await db.from('sign_in_phones').select('owner_id').in('phone', [digits, ...codes.map((code) => code + digits)]).order('created_at').limit(5)
  if (error) throw new Error(error.message)
  const emails = await Promise.all(found.map(async ({ owner_id }) => (await accounts().getUser({ id: owner_id })).data.user?.email))
  for (const email of emails.length ? emails : ['nobody@example.com']) { // the same work for a number that nobody has
    if (!email) continue
    const { status, code, session } = await tryPassword(email, password)
    if (session) await accounts().revokeSession({ token: session }) // the browser makes its own
    // These two come only after the right password. The browser gets the same answer when it signs in, and explains it.
    if (status === 200 || code === 'EMAIL_NOT_VERIFIED' || code === 'BANNED_USER') return Response.json({ email })
    if (status === 429) return Response.json({}, { status: 429 })
  }
  return wrong()
})
