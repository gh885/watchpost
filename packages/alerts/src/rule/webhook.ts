import { InvalidError } from "@watchpost/failure"
import { Effect } from "effect"

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
])

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".arpa"]

const parseIpv4 = (host: string): readonly [number, number, number, number] | null => {
  const parts = host.split(".")
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/u.test(part)) return null
    const value = Number(part)
    if (value < 0 || value > 255) return null
    octets.push(value)
  }
  const [a, b, c, d] = octets
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null
  return [a, b, c, d]
}

const isPrivateIpv4 = ([a, b, c]: readonly [number, number, number, number]): boolean =>
  a === 0 ||
  a === 10 ||
  a === 127 ||
  (a === 100 && b >= 64 && b <= 127) ||
  (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b <= 31) ||
  (a === 192 && b === 0 && (c === 0 || c === 2)) ||
  (a === 192 && b === 168) ||
  (a === 198 && (b === 18 || b === 19)) ||
  (a === 198 && b === 51 && c === 100) ||
  (a === 203 && b === 0 && c === 113) ||
  a >= 224

const parseIpv6Segment = (segment: string): readonly number[] | null => {
  if (segment === "") return []
  const parts = segment.split(":")
  const groups: number[] = []
  for (const [index, part] of parts.entries()) {
    if (index === parts.length - 1 && part.includes(".")) {
      const ipv4 = parseIpv4(part)
      if (ipv4 === null) return null
      groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3])
    } else {
      if (!/^[0-9a-fA-F]{1,4}$/u.test(part)) return null
      groups.push(Number.parseInt(part, 16))
    }
  }
  return groups
}

const expandIpv6 = (raw: string): readonly number[] | null => {
  const cleaned = raw.replace(/^\[|\]$/gu, "").split("%")[0] ?? ""
  if (cleaned === "" || !cleaned.includes(":")) return null
  const halves = cleaned.split("::")
  if (halves.length > 2) return null
  const left = halves[0]
  if (left === undefined) return null
  const head = parseIpv6Segment(left)
  const right = halves[1]
  const tail = right !== undefined ? parseIpv6Segment(right) : []
  if (head === null || tail === null) return null
  if (halves.length === 1) return head.length === 8 ? head : null
  const missing = 8 - head.length - tail.length
  if (missing < 1) return null
  return [...head, ...Array<number>(missing).fill(0), ...tail]
}

const mappedIpv4 = (hi: number, lo: number): readonly [number, number, number, number] => [
  (hi >> 8) & 0xff,
  hi & 0xff,
  (lo >> 8) & 0xff,
  lo & 0xff,
]

const isPrivateIpv6 = (groups: readonly number[]): boolean => {
  if (groups.length !== 8) return true
  const g0 = groups[0] ?? 0
  const g1 = groups[1] ?? 0
  const g5 = groups[5] ?? 0
  const g6 = groups[6] ?? 0
  const g7 = groups[7] ?? 0
  const zeroHead = groups.slice(0, 5).every((group) => group === 0)
  if (zeroHead && g5 === 0 && g6 === 0 && g7 <= 1) return true
  if (zeroHead && (g5 === 0xffff || g5 === 0) && isPrivateIpv4(mappedIpv4(g6, g7))) return true
  if ((g0 & 0xfe00) === 0xfc00 || (g0 & 0xffc0) === 0xfe80 || (g0 & 0xff00) === 0xff00) {
    return true
  }
  if (g0 === 0x2001 && g1 === 0x0db8) return true
  const isNat64 = g0 === 0x0064 && g1 === 0xff9b && groups.slice(2, 6).every((group) => group === 0)
  return isNat64 && isPrivateIpv4(mappedIpv4(g6, g7))
}

export const isPrivateIpAddress = (address: string): boolean => {
  const normalized = address.trim().replace(/^\[|\]$/gu, "")
  const ipv4 = parseIpv4(normalized)
  if (ipv4 !== null) return isPrivateIpv4(ipv4)
  const ipv6 = expandIpv6(normalized)
  if (ipv6 !== null) return isPrivateIpv6(ipv6)
  return false
}

const isBlockedHostname = (hostname: string): boolean => {
  const lower = hostname.toLowerCase().replace(/\.$/u, "")
  if (lower === "" || BLOCKED_HOSTNAMES.has(lower)) return true
  return BLOCKED_SUFFIXES.some((suffix) => lower.endsWith(suffix))
}

export const validateWebhookUrl = (
  rawUrl: string,
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<URL, InvalidError> =>
  Effect.suspend(() => {
    let parsed: URL
    try {
      parsed = new URL(rawUrl)
    } catch {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 格式无效" }))
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 必须使用 http 或 https 协议" }))
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 不能包含认证凭据" }))
    }
    const hostname = parsed.hostname.replace(/^\[|\]$/gu, "")
    if (hostname === "") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 缺少主机名" }))
    }
    if (options?.allowPrivateTargets !== true) {
      if (isBlockedHostname(hostname) || isPrivateIpAddress(hostname)) {
        return Effect.fail(new InvalidError({ reason: "Webhook URL 禁止指向本地或内网地址" }))
      }
    }
    return Effect.succeed(parsed)
  })
