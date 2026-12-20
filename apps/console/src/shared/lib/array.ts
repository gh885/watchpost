export function uniqueBy<T>(items: readonly T[], key: (item: T) => string): readonly T[] {
  return [...new Map(items.map((item) => [key(item), item])).values()]
}

export function occurrenceKeys<T>(
  items: readonly T[],
  key: (item: T) => string,
): readonly string[] {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const base = key(item)
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return `${base}#${count}`
  })
}
