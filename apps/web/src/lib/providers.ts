/** AI services a person can bring their own key for. All four speak the same chat format. */
export type Provider = {
  name: string
  url: string
  models: string[] // tried in order when one is busy
  settings: Record<string, unknown>
  keysAt: string
  voice?: string // its model for turning speech into text
}
export const providers = {
  // shortcut: Claude through its OpenAI-style endpoint, which has no prompt caching; use the native API if volume grows.
  claude: { name: 'Claude', url: 'https://api.anthropic.com/v1', models: ['claude-sonnet-5-6'], settings: { max_completion_tokens: 4000 }, keysAt: 'https://platform.claude.com/settings/keys' },
  // On this endpoint the model takes tools only with reasoning off.
  chatgpt: { name: 'ChatGPT', url: 'https://api.openai.com/v1', models: ['gpt-6-luna'], settings: { max_completion_tokens: 2000, reasoning_effort: 'none' }, keysAt: 'https://platform.openai.com/api-keys', voice: 'gpt-transcribe' },
  gemini: { name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-helium'], settings: { max_completion_tokens: 4000, reasoning_effort: 'low' }, keysAt: 'https://aistudio.google.com/apikey' },
  // The free plan allows 8,000 tokens a minute for each model, so answers are kept short and the second model has its own allowance.
  groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1', models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], settings: { max_completion_tokens: 1200, reasoning_effort: 'low', include_reasoning: false }, keysAt: 'https://console.groq.com/keys', voice: 'whisper-large-v3' },
} satisfies Record<string, Provider>
export type ProviderId = keyof typeof providers
export const isProvider = (id: unknown): id is ProviderId => typeof id === 'string' && Object.hasOwn(providers, id)
