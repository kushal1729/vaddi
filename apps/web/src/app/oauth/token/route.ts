import { visitor } from '@/lib/server'

export async function POST(request: Request) {
  const form = await request.formData().catch(() => new FormData())
  const get = (name: string) => String(form.get(name) ?? '')
  const refuse = (error: string) => Response.json({ error }, { status: 400, headers: { 'cache-control': 'no-store' } })
  if (get('grant_type') !== 'authorization_code') return refuse('unsupported_grant_type')
  const { data: token, error } = await visitor().rpc('redeem_code', { code: get('code'), verifier: get('code_verifier'), client_id: get('client_id'), redirect_uri: get('redirect_uri') })
  if (error) console.error('Code not redeemed:', error.message)
  if (!token) return refuse('invalid_grant')
  return Response.json({ access_token: token, token_type: 'Bearer', expires_in: 30 * 86_400, scope: 'book:read' }, { headers: { 'cache-control': 'no-store' } })
}
