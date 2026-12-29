/** The words of one feature. TypeScript refuses a language that misses a key or adds one of its own. */
export const words = <K extends string>(all: { en: Record<K, string>; te: Record<NoInfer<K>, string>; hi: Record<NoInfer<K>, string> }) => all
