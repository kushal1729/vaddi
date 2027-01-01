import { accounts, answering, asServer, bearer, bodyOf, forUser, tryPassword } from '@/lib/server'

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
  const { password } = await bodyOf(request)
  if (typeof password !== 'string') return Response.json({}, { status: 400 })
  const caller = await callerOf(request)
  if (!caller) return Response.json({}, { status: 401 })
  // The address comes from the account, never from the request: otherwise this would be a place to try passwords on other people's accounts.
  const email = (await accounts().getUser({ id: caller })).data.user?.email
  if (!email) return Response.json({}, { status: 500 })
  const signIn = await tryPassword(email, password)
  if (signIn.status !== 200) return Response.json({ code: signIn.code }, { status: signIn.status })
  if (signIn.userId !== caller) return Response.json({}, { status: 403 })
  await asServer().rpc('count_rows') // without it, erasing a book that was just brought in can take minutes
  const { error } = await accounts().deleteUser({ userId: caller })
  if (!error) return Response.json({})
  console.error('Account not deleted:', error.message)
  return Response.json({}, { status: 500 })
})
