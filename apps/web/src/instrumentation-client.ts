// Runs before the first page, on the website and in the phone app.

// The whole book is grouped this way, and the iPhones that stop at iOS 16 cannot do it.
Map.groupBy ??= <K, T>(items: Iterable<T>, keyOf: (item: T, index: number) => K) => {
  const groups = new Map<K, T[]>()
  let index = 0
  for (const item of items) {
    const key = keyOf(item, index++), group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}

if (process.env.APP_BUILD === '1') void import('@/lib/phone').then(({ start }) => start())
