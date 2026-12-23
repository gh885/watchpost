import { Option } from "effect"

export const MAX_FIELD_LENGTH = 200

const isControl = (code: number): boolean =>
  code !== 0x0a && code !== 0x09 && (code < 0x20 || code === 0x7f)

const stripControl = (text: string): string =>
  Array.from(text, (character) =>
    isControl(character.codePointAt(0) ?? 0) ? " " : character,
  ).join("")

export const sanitize = (text: string): string => stripControl(text).trim()

export const clip = (text: string, limit: number): string => stripControl(text).slice(0, limit)

export const cleanNonEmpty = (value: Option.Option<string>, limit: number): Option.Option<string> =>
  Option.filter(
    Option.map(value, (text) => sanitize(text).slice(0, limit)),
    (text) => text !== "",
  )

export const present = <K extends string, V>(
  key: K,
  option: Option.Option<V>,
): { readonly [P in K]?: V } => {
  if (Option.isNone(option)) return {}
  const entry: { [P in K]?: V } = {}
  entry[key] = option.value
  return entry
}
