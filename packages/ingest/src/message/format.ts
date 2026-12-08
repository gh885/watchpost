import { Option } from "effect"

const PLACEHOLDER_PATTERN = /%([%sdifjoO])/gu

const stringifyJson = (value: unknown): Option.Option<string> =>
  Option.fromUndefinedOr(JSON.stringify(value))

const renderValue = (kind: string, value: unknown): string =>
  kind === "j" ? Option.getOrElse(stringifyJson(value), () => String(value)) : String(value)

export const format = (template: string, params: readonly unknown[]): Option.Option<string> => {
  let cursor = 0
  const missing: boolean[] = []

  const text = template.replaceAll(PLACEHOLDER_PATTERN, (match, kind: string) => {
    if (kind === "%") return "%"

    if (cursor >= params.length) {
      missing.push(true)
      return match
    }

    const value = params[cursor]
    cursor += 1
    return renderValue(kind, value)
  })

  return missing.length > 0 ? Option.none() : Option.some(text)
}
