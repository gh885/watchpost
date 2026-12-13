const isControl = (code: number): boolean => {
  if (code === 0x0a || code === 0x09) return false
  return code < 0x20 || code === 0x7f
}

export const sanitize = (text: string): string =>
  Array.from(text, (character) => (isControl(character.codePointAt(0) ?? 0) ? " " : character))
    .join("")
    .trim()

const clamp = (text: string, limit: number): string =>
  text.length > limit ? text.slice(0, limit) : text

export const clean = (text: string, limit: number): string => clamp(sanitize(text), limit)

export const clip = (text: string, limit: number): string =>
  clamp(
    Array.from(text, (character) =>
      isControl(character.codePointAt(0) ?? 0) ? " " : character,
    ).join(""),
    limit,
  )
