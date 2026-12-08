import { Option } from "effect"

const MAX_TITLE_LENGTH = 200

const condense = (text: string): string => text.replaceAll(/\s+/gu, " ").trim()

export const formatTitle = (parts: readonly Option.Option<string>[]): Option.Option<string> => {
  const joined = parts
    .flatMap((part) =>
      Option.match(part, {
        onNone: () => [],
        onSome: (value) => [value],
      }),
    )
    .filter((part) => part !== "")
    .join(": ")
  const text = condense(joined)
  if (text === "") return Option.none()
  return Option.some(text.length > MAX_TITLE_LENGTH ? `${text.slice(0, MAX_TITLE_LENGTH)}…` : text)
}
