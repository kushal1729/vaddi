import { siteOf } from '@/lib/connect'

export function GET(request: Request) {
  const site = siteOf(request)
  return Response.json({ resource: `${site}/mcp`, resource_name: 'Vaddi', authorization_servers: [site], scopes_supported: ['book:read'], bearer_methods_supported: ['header'] }, { headers: { 'cache-control': 'no-store' } })
}
