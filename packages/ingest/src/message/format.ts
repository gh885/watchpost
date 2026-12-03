const PLACEHOLDER_PATTERN = /%([%sdifjoO])/gu

const renderValue = (kind: string, value: unknown): string =>
  kind === "j" ? (JSON.stringify(value) ?? String(value)) : String(value)

export const format = (template: string, params: ReadonlyArray<unknown>): string | undefined => {
  let cursor = 0
  let missing = false

  const text = template.replaceAll(PLACEHOLDER_PATTERN, (match, kind: string) => {
    if (kind === "%") return "%"

    if (cursor >= params.length) {
      missing = true
      return match
    }

    const value = params[cursor]
    cursor += 1
    return renderValue(kind, value)
  })

  return missing ? undefined : text
}
