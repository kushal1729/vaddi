import { siteOf } from '@/lib/connect'

export function GET(request: Request) {
  const site = siteOf(request)
  return Response.json({
    issuer: site, authorization_endpoint: `${site}/connect`, token_endpoint: `${site}/oauth/token`, registration_endpoint: `${site}/oauth/register`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['book:read'], authorization_response_iss_parameter_supported: true,
  }, { headers: { 'cache-control': 'no-store' } })
}
