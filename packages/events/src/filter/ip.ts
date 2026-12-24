import { Option } from "effect"

type ParsedIp =
  | { readonly family: 4; readonly value: bigint }
  | { readonly family: 6; readonly value: bigint }

const parseIpv4 = (raw: string): Option.Option<bigint> => {
  const parts = raw.split(".")
  if (parts.length !== 4) return Option.none()
  let result = 0n
  for (const part of parts) {
    if (!/^\d{1,3}$/u.test(part)) return Option.none()
    const num = Number(part)
    if (num < 0 || num > 255) return Option.none()
    result = (result << 8n) | BigInt(num)
  }
  return Option.some(result)
}

const parseIpv6Groups = (segment: string): Option.Option<readonly bigint[]> => {
  if (segment === "") return Option.some([])
  const parts = segment.split(":")
  const groups: bigint[] = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part === undefined || part === "") return Option.none()
    if (i === parts.length - 1 && part.includes(".")) {
      const v4 = parseIpv4(part)
      if (Option.isNone(v4)) return Option.none()
      groups.push((v4.value >> 16n) & 0xffffn, v4.value & 0xffffn)
      continue
    }
    if (!/^[0-9a-f]{1,4}$/iu.test(part)) return Option.none()
    groups.push(BigInt(`0x${part}`))
  }
  return Option.some(groups)
}

const parseIpv6 = (raw: string): Option.Option<bigint> => {
  const halves = raw.split("::")
  if (halves.length > 2) return Option.none()
  const left = parseIpv6Groups(halves[0] ?? "")
  if (Option.isNone(left)) return Option.none()
  const right = halves.length === 2 ? parseIpv6Groups(halves[1] ?? "") : Option.some([])
  if (Option.isNone(right)) return Option.none()

  const total = left.value.length + right.value.length
  if (halves.length === 1 && total !== 8) return Option.none()
  if (halves.length === 2 && total > 8) return Option.none()

  const zeros = 8 - total
  let result = 0n
  for (const group of left.value) result = (result << 16n) | group
  for (let i = 0; i < zeros; i++) result <<= 16n
  for (const group of right.value) result = (result << 16n) | group
  return Option.some(result)
}

const parseIp = (raw: string): Option.Option<ParsedIp> => {
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === "") return Option.none()
  const unmapped = trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed
  const v4 = parseIpv4(unmapped)
  if (Option.isSome(v4)) return Option.some({ family: 4, value: v4.value })
  const v6 = parseIpv6(trimmed)
  if (Option.isSome(v6)) return Option.some({ family: 6, value: v6.value })
  return Option.none()
}

const matchesCidrRule = (client: ParsedIp, rule: string): boolean => {
  const trimmed = rule.trim()
  if (trimmed === "") return false
  const slashIdx = trimmed.indexOf("/")
  const ipPart = slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx)
  const parsedRule = parseIp(ipPart)
  if (Option.isNone(parsedRule) || parsedRule.value.family !== client.family) return false

  const totalBits = client.family === 4 ? 32 : 128
  if (slashIdx === -1) return client.value === parsedRule.value.value

  const prefixText = trimmed.slice(slashIdx + 1)
  if (!/^\d{1,3}$/u.test(prefixText)) return false
  const prefix = Number(prefixText)
  if (prefix < 0 || prefix > totalBits) return false
  if (prefix === 0) return true

  const shift = BigInt(totalBits - prefix)
  return client.value >> shift === parsedRule.value.value >> shift
}

export const matchesAnyIp = (
  clientIp: Option.Option<string>,
  rules: readonly string[],
): boolean => {
  if (Option.isNone(clientIp) || rules.length === 0) return false
  const parsedClient = parseIp(clientIp.value)
  if (Option.isNone(parsedClient)) return false
  return rules.some((rule) => matchesCidrRule(parsedClient.value, rule))
}
