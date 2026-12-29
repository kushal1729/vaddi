import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { answering, bearer, forUser } from '@/lib/server'

/** Who a token belongs to. The backend checks the token first, so what it says can be believed. */
async function callerOf(request: Request) {
  const { error } = await forUser(request).from('consents').select('id').limit(1)
  if (error) return null
  return JSON.parse(Buffer.from(bearer(request)!.split('.')[1]!, 'base64url').toString()).sub as string
}

/**
 * Deletes an account and, through the database's cascades, every record in it.
 * The backend has no endpoint for this, so the server does it, and only for someone who is signed in to that account and knows its password.
 */
export const POST = answering(async (request) => {
  const { email, password } = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (typeof email !== 'string' || typeof password !== 'string') return Response.json({}, { status: 400 })
  const caller = await callerOf(request)
  if (!caller) return Response.json({}, { status: 401 })
  const url = process.env.AMPLIFY_BACKEND_URL!
  const signIn = await fetch(`${url}/auth/sign-in/email`, {
    method: 'POST',
    headers: { apikey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, 'content-type': 'application/json', origin: new URL(url).origin },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  })
  const answer = await signIn.json().catch(() => ({}))
  if (!signIn.ok) return Response.json({ code: answer.code }, { status: signIn.status })
  if (answer.user?.id !== caller) return Response.json({}, { status: 403 })
  const { error } = await createServerAdmin({ baseUrl: `${url}/auth` }).deleteUser({ userId: caller })
  if (!error) return Response.json({})
  console.error('Account not deleted:', error.message)
  return Response.json({}, { status: 500 })
})
