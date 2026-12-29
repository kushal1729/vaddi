import { expect, it } from 'vitest'
import { appAt, makeClientId, readClientId, readRequest } from './connect'

const claude = 'https://claude.ai/api/mcp/auth_callback'
const link = (changes: Record<string, string> = {}) => new URLSearchParams({ response_type: 'code', client_id: makeClientId('Claude వడ్డీ', [claude]), redirect_uri: claude, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256', state: 's', ...changes })

it('knows the apps it may send people back to', () => {
  expect(appAt(claude, 'anything')).toBe('Claude')
  for (const chatgpt of ['https://chatgpt.com/connector/oauth/abc', 'https://chatgpt.com/connector_platform_oauth_redirect']) expect(appAt(chatgpt, 'x')).toBe('ChatGPT')
  expect(appAt('http://localhost:3118/callback', 'Claude Code')).toBe('Claude Code')
  for (const bad of [`${claude}?next=https://evil.example`, 'https://claude.ai/login?next=https://evil.example', 'https://chatgpt.com/connector/oauth/../../out', 'https://claude.ai.evil.example/cb', 'https://evil.example/claude.ai', 'http://claude.ai/cb', 'https://claude.ai:8443/cb', 'https://user@claude.ai/cb', 'https://localhost/cb', 'javascript:alert(1)', 'claude.ai', 'https://constructor/']) expect(appAt(bad, 'Claude'), bad).toBeNull()
})

it('accepts only a complete link that matches what the app registered', () => {
  expect(readClientId(makeClientId('వడ్డీ', [claude]))).toEqual({ name: 'వడ్డీ', redirects: [claude] })
  expect(readRequest(link())).toMatchObject({ app: 'Claude', redirect: claude, state: 's', local: false })
  for (const change of [{ client_id: 'nonsense' }, { redirect_uri: 'https://claude.ai/other' }, { code_challenge: '' }, { code_challenge_method: 'plain' }, { response_type: 'token' }, { client_id: makeClientId('Claude', ['https://evil.example/']), redirect_uri: 'https://evil.example/' }] as Record<string, string>[]) {
    expect(readRequest(link(change)), JSON.stringify(change)).toBeNull()
  }
})
