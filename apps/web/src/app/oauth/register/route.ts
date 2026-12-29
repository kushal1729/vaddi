import { appAt, makeClientId } from '@/lib/connect'

export async function POST(request: Request) {
  const { client_name, redirect_uris } = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const name = typeof client_name === 'string' && client_name.trim() ? client_name.trim().slice(0, 100) : 'AI app'
  const known = Array.isArray(redirect_uris) && redirect_uris.length > 0 && redirect_uris.length <= 10 && redirect_uris.every((uri) => typeof uri === 'string' && appAt(uri, name))
  if (!known) return Response.json({ error: 'invalid_redirect_uri', error_description: 'Vaddi connects to Claude, ChatGPT and tools on your own computer.' }, { status: 400 })
  const client_id = makeClientId(name, redirect_uris)
  if (client_id.length > 4000) return Response.json({ error: 'invalid_client_metadata' }, { status: 400 })
  return Response.json(
    { client_id, client_name: name, redirect_uris, client_id_issued_at: Math.floor(Date.now() / 1000), token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'] },
    { status: 201, headers: { 'cache-control': 'no-store' } },
  )
}
