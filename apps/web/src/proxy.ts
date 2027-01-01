import { NextResponse, type NextRequest } from 'next/server'

/** The phone app's pages have these addresses of their own, on Android and on an iPhone. No other site's pages may call the server. */
const phoneApp = ['https://localhost', 'capacitor://localhost']

export const config = { matcher: '/api/:path*' }

/** Lets the phone app read the server's answers. Every route still checks who is asking. */
export function proxy(request: NextRequest) {
  const origin = request.headers.get('origin') ?? ''
  if (!phoneApp.includes(origin)) return NextResponse.next()
  const allowed = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  if (request.method !== 'OPTIONS') return NextResponse.next({ headers: allowed })
  return new NextResponse(null, { status: 204, headers: { ...allowed, 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '7200' } })
}
