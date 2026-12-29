import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'

/**
 * Deletes an account and, through the database's cascades, every record in it.
 * The backend has no endpoint for this, so the server does it, and only for someone who knows the password.
 */
export async function POST(request: Request) {
  const { email, password } = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (typeof email !== 'string' || typeof password !== 'string') return Response.json({}, { status: 400 })
  const url = process.env.AMPLIFY_BACKEND_URL!
  const signIn = await fetch(`${url}/auth/sign-in/email`, {
    method: 'POST',
    headers: { apikey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, 'content-type': 'application/json', origin: new URL(url).origin },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  })
  const answer = await signIn.json().catch(() => ({}))
  if (!signIn.ok) return Response.json({ code: answer.code }, { status: signIn.status })
  const { error } = await createServerAdmin({ baseUrl: `${url}/auth` }).deleteUser({ userId: answer.user.id })
  if (!error) return Response.json({})
  console.error('Account not deleted:', error.message)
  return Response.json({}, { status: 500 })
}
