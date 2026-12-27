import { BlockList, isIP } from "node:net"

import { Option } from "effect"

const unmapped = (ip: string): string => (ip.startsWith("::ffff:") ? ip.slice(7) : ip)

const parseRule = (
  rule: string,
): { readonly address: string; readonly prefix: number; readonly family: 4 | 6 } | null => {
  const trimmed = rule.trim()
  if (trimmed === "") return null
  const slashIdx = trimmed.indexOf("/")
  const rawIp = (slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx)).toLowerCase()
  const address = unmapped(rawIp)
  const family = isIP(address)
  if (family !== 4 && family !== 6) return null

  const maxPrefix = family === 4 ? 32 : 128
  if (slashIdx === -1) return { address, prefix: maxPrefix, family }

  const prefixText = trimmed.slice(slashIdx + 1)
  if (!/^\d{1,3}$/u.test(prefixText)) return null
  const prefix = Number(prefixText)
  if (prefix < 0 || prefix > maxPrefix) return null
  return { address, prefix, family }
}

export const matchesAnyIp = (
  clientIp: Option.Option<string>,
  rules: readonly string[],
): boolean => {
  if (Option.isNone(clientIp) || rules.length === 0) return false
  const client = unmapped(clientIp.value.trim().toLowerCase())
  const clientFamily = isIP(client)
  if (clientFamily === 0) return false

  const blockList = new BlockList()
  let hasRule = false
  for (const rule of rules) {
    const parsed = parseRule(rule)
    if (parsed === null || parsed.family !== clientFamily) continue
    blockList.addSubnet(parsed.address, parsed.prefix, parsed.family === 4 ? "ipv4" : "ipv6")
    hasRule = true
  }
  return hasRule && blockList.check(client, clientFamily === 4 ? "ipv4" : "ipv6")
}
