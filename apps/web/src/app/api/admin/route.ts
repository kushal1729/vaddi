import { accounts, answering, asServer, bodyOf, forUser } from '@/lib/server'

/** What the app needs from whoever runs it. */
const needs = {
  assistant: ['GROQ_API_KEY', 'AI_KEY_SECRET'],
  alerts: ['ALERTS_SECRET', 'PUSH_PUBLIC_KEY', 'PUSH_PRIVATE_KEY'],
  operator: ['OPERATOR_NAME', 'OPERATOR_ADDRESS', 'SUPPORT_EMAIL'],
}
export type Needs = keyof typeof needs

/** Which of it this server does not have yet. Never what is in it. */
export const GET = answering(async (request) => {
  const { data } = await forUser(request).rpc('is_admin')
  if (!data) return Response.json({}, { status: 403 })
  return Response.json({ missing: Object.entries(needs).flatMap(([name, keys]) => (keys.every((key) => process.env[key]) ? [] : name)) })
})

/** What an admin can do to an account that the database cannot, because it is about signing in. The rest is admin_act in the database. */
const acts: Record<string, (userId: string) => Promise<{ error: Error | null }>> = {
  suspended: (userId) => accounts().banUser({ userId }),
  let_back: (userId) => accounts().unbanUser({ userId }),
  signed_out: (userId) => accounts().revokeUserSessions({ userId }),
  async deleted(userId) {
    await asServer().rpc('count_rows') // see api/delete-account
    return accounts().deleteUser({ userId })
  },
}
export const POST = answering(async (request) => {
  const { action, about } = await bodyOf(request)
  const act = typeof action === 'string' && Object.hasOwn(acts, action) && acts[action]
  if (!act || typeof about !== 'string') return Response.json({}, { status: 400 })
  const db = forUser(request)
  if (!(await db.rpc('may_manage', { about })).data) return Response.json({}, { status: 403 })
  const { error } = await act(about)
  if (error) throw new Error(error.message)
  const noted = await db.rpc('admin_act', { action, about })
  if (noted.error) throw new Error(noted.error.message)
  return Response.json({})
})
