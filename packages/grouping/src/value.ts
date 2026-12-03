import { clean } from "./text.ts"

const MAX_VALUE_LENGTH = 200

const PLACEHOLDERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, "<uuid>"],
  [/https?:\/\/\S+/giu, "<url>"],
  [/"[^"]*"|'[^']*'|`[^`]*`/gu, "<str>"],
  [/\b0x[0-9a-f]+\b/giu, "<hex>"],
  [/\b[0-9a-f]{8,}\b/giu, "<hex>"],
  [/\b\d+(?:\.\d+)?\b/gu, "<num>"],
]

export const normalizeValue = (text: string): string =>
  clean(
    PLACEHOLDERS.reduce(
      (current, [pattern, placeholder]) => current.replaceAll(pattern, placeholder),
      text,
    ),
    MAX_VALUE_LENGTH,
  )
