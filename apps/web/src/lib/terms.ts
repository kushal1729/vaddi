/** Raise a version when the terms, or what goes to an AI service, change in a way people must agree to again. */
export const TERMS_VERSION = '2027-01-01'
const AI_VERSION = '2026-12-30'

/** Each AI company is agreed to by itself, because each is somebody else who sees the question. */
export const aiVersion = (provider: string) => `${AI_VERSION} ${provider}`
/** `said` holds what a person answered, newest first. A "no" takes back everything before it. */
export function mayAsk(said: { version: string; given: boolean }[], provider: string) {
  for (const { version, given } of said) {
    if (!given) return false
    if (version === aiVersion(provider)) return true
  }
  return false
}
