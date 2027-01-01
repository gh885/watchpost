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

export const cleanNonEmpty = (
  value: string | undefined,
  limit = MAX_FIELD_LENGTH,
): Option.Option<string> => {
  if (value === undefined) return Option.none()
  const text = sanitize(value).slice(0, limit)
  return text === "" ? Option.none() : Option.some(text)
}
