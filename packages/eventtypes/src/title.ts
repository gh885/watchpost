const MAX_TITLE_LENGTH = 200

const condense = (text: string): string => text.replaceAll(/\s+/gu, " ").trim()

export const formatTitle = (parts: ReadonlyArray<string | undefined>): string | undefined => {
  const text = condense(parts.filter((part) => part !== undefined && part !== "").join(": "))
  if (text === "") return undefined
  return text.length > MAX_TITLE_LENGTH ? `${text.slice(0, MAX_TITLE_LENGTH)}…` : text
}
