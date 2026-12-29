/** Mirrors the database: lower case, single spaces, nothing invisible. Joiners stay, because Telugu and Hindi need them. */
export const tidyName = (text: string) =>
  text.replace(/[\u0001-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

const notInitials = new Set(['dr', 'mr', 'mrs', 'ms', 'smt', 'jr', 'sr', 'st', 'ch', 'sk', 'md', 'bh', 'sh'])
/** How a stored name is shown: a capital on each word, and on every letter of initials such as "kv rao". */
export const showName = (name: string) =>
  name.replace(/[\p{L}\p{M}\p{N}\u200C\u200D]+/gu, (word) =>
    /^[b-df-hj-np-tv-xz]{2,3}$/.test(word) && !notInitials.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1))
