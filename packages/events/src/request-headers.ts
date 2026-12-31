import { Predicate } from "effect"

export const AUTO_IP_TOKEN = "{{auto}}"

export const requestHeaderMap = (headers: unknown): ReadonlyMap<string, string> => {
  const map = new Map<string, string>()
  if (Array.isArray(headers)) {
    for (const item of headers) {
      if (Array.isArray(item) && item.length === 2 && typeof item[0] === "string") {
        const key = item[0].toLowerCase()
        if (typeof item[1] === "string" && !map.has(key)) map.set(key, item[1])
      }
    }
    return map
  }
  if (Predicate.isObject(headers)) {
    for (const [key, value] of Object.entries(headers)) {
      if (typeof value === "string") map.set(key.toLowerCase(), value)
    }
  }
  return map
}
