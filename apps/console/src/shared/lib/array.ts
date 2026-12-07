export function uniqueBy<T>(items: ReadonlyArray<T>, key: (item: T) => string): ReadonlyArray<T> {
  return [...new Map(items.map((item) => [key(item), item])).values()]
}
