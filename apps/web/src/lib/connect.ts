/**
 * Lets AI apps such as Claude and ChatGPT read a user's book after the user approves it (OAuth 2.1 with PKCE).
 * Only these exact return addresses are allowed. Allowing any page of a site would let one that forwards visitors pass the code to a stranger.
 */
const apps: [string, RegExp][] = [
  ['Claude', /^https:\/\/claude\.(ai|com)\/api\/mcp\/auth_callback$/],
  ['ChatGPT', /^https:\/\/chatgpt\.com\/(connector_platform_oauth_redirect|connector\/oauth\/[\w-]+)$/],
]
const onThisComputer = ['localhost', '127.0.0.1', '[::1]'] // Claude Code, Codex and other command-line tools

/** The app a return address belongs to, or null when it is not one we know. */
export function appAt(redirect: string, clientName: string): string | null {
  const known = apps.find(([, address]) => address.test(redirect))
  if (known) return known[0]
  const url = URL.canParse(redirect) ? new URL(redirect) : null
  return url?.protocol === 'http:' && onThisComputer.includes(url.hostname) && !url.username && !url.password && !url.hash ? clientName.slice(0, 100) : null
}

/** Registration is open and gives no rights, so the id simply carries what was registered and nothing is stored. */
const encoder = new TextEncoder()
export function makeClientId(name: string, redirects: string[]) {
  return btoa(String.fromCharCode(...encoder.encode(JSON.stringify([name, redirects])))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
export function readClientId(id: string): { name: string; redirects: string[] } | null {
  try {
    const bytes = Uint8Array.from(atob(id.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
    const [name, redirects] = JSON.parse(new TextDecoder().decode(bytes))
    return typeof name === 'string' && Array.isArray(redirects) ? { name, redirects } : null
  } catch {
    return null
  }
}

/** Checks the link an AI app opened. Null when any part is missing or does not match. */
export function readRequest(query: URLSearchParams) {
  const get = (name: string) => query.get(name) ?? ''
  const client = readClientId(get('client_id'))
  const redirect = get('redirect_uri')
  if (!client || !client.redirects.includes(redirect)) return null
  const app = appAt(redirect, client.name)
  if (!app || get('response_type') !== 'code' || get('code_challenge_method') !== 'S256' || get('code_challenge').length !== 43) return null
  return { app, clientId: get('client_id'), redirect, state: query.get('state'), challenge: get('code_challenge'), local: redirect.startsWith('http:') }
}

/**
 * This site's own address, for links an AI app will trust. A visitor can put anything in the host headers, so they
 * are believed only on this computer. Online, SITE_URL must say it.
 */
export function siteOf(request: Request) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '')
  if (process.env.AMPLIFY_DEPLOYMENT_ID) throw new Error('Set SITE_URL to this site’s address')
  const host = request.headers.get('host') ?? ''
  return URL.canParse(`http://${host}`) && onThisComputer.includes(new URL(`http://${host}`).hostname) ? `http://${host}` : 'http://localhost:3000'
}
