import { Option } from "effect"

const readItem = Option.liftThrowable((key: string) => window.localStorage.getItem(key))

const writeItem = Option.liftThrowable((key: string, value: string) => {
  window.localStorage.setItem(key, value)
})

export const readStored = (key: string): Option.Option<string> =>
  typeof window === "undefined"
    ? Option.none()
    : Option.flatMap(readItem(key), Option.fromNullishOr)

export const writeStored = (key: string, value: string): void => {
  if (typeof window === "undefined") return
  writeItem(key, value)
}
