import { Option, Schema } from "effect"
import { useCallback, useMemo, useSyncExternalStore } from "react"

const STORAGE_EVENT = "watchpost:storage"

const readItem = Option.liftThrowable((key: string) => window.localStorage.getItem(key))

const writeItem = Option.liftThrowable((key: string, value: string) => {
  window.localStorage.setItem(key, value)
})

const readStored = (key: string): Option.Option<string> =>
  typeof window === "undefined"
    ? Option.none()
    : Option.flatMap(readItem(key), Option.fromNullishOr)

const writeStored = (key: string, value: string): void => {
  if (typeof window === "undefined") return
  writeItem(key, value)
  window.dispatchEvent(new CustomEvent<string>(STORAGE_EVENT, { detail: key }))
}

export const readStoredJson = <S extends Schema.Top & { readonly DecodingServices: never }>(
  key: string,
  schema: S,
): Option.Option<S["Type"]> => {
  const decode = Schema.decodeUnknownOption(Schema.fromJsonString(schema))
  return Option.flatMap(readStored(key), decode)
}

export const writeStoredJson = (key: string, value: unknown): void => {
  try {
    writeStored(key, JSON.stringify(value))
  } catch {
    return
  }
}

function subscribeStorage(key: string, onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) onChange()
  }
  const onLocal = (event: Event) => {
    if (event instanceof CustomEvent && event.detail === key) onChange()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(STORAGE_EVENT, onLocal)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(STORAGE_EVENT, onLocal)
  }
}

export function useStoredState<T>(
  key: string,
  parse: (raw: Option.Option<string>) => T,
  serialize: (value: T) => string,
  fallback: T,
): readonly [T, (next: T) => void, (updater: (previous: T) => T) => void] {
  const subscribe = useCallback((onChange: () => void) => subscribeStorage(key, onChange), [key])
  const raw = useSyncExternalStore(
    subscribe,
    () => Option.getOrUndefined(readStored(key)),
    () => undefined,
  )
  const value = useMemo(
    () => (raw === undefined ? fallback : parse(Option.some(raw))),
    [fallback, parse, raw],
  )
  const setValue = useCallback(
    (next: T) => {
      writeStored(key, serialize(next))
    },
    [key, serialize],
  )
  const updateValue = useCallback(
    (updater: (previous: T) => T) => {
      writeStored(key, serialize(updater(parse(readStored(key)))))
    },
    [key, parse, serialize],
  )
  return [value, setValue, updateValue] as const
}
