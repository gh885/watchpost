export type Compacted<T extends object> = {
  readonly [K in keyof T as undefined extends T[K] ? never : K]: Exclude<T[K], undefined>
} & {
  readonly [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>
}

export function compact<const T extends object>(input: T): Compacted<T>
export function compact(input: object): object {
  const output: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) output[key] = value
  }
  return output
}
