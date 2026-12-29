import type { Key, Values } from './all'

/** An error whose message the person should read, in their language. */
export class Say extends Error {
  constructor(readonly key: Key, readonly values?: Values) {
    super(key)
  }
}
