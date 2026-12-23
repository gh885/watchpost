import { BlockList, isIP } from "node:net"

const RESERVED_IPV4_CIDRS: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
]

const RESERVED_IPV6_CIDRS: readonly (readonly [string, number])[] = [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["2001:db8::", 32],
]

const PRIVATE_IP_BLOCKLIST = (() => {
  const blockList = new BlockList()
  for (const [network, prefix] of RESERVED_IPV4_CIDRS) {
    blockList.addSubnet(network, prefix, "ipv4")
    blockList.addSubnet(`::${network}`, 96 + prefix, "ipv6")
    blockList.addSubnet(`64:ff9b::${network}`, 96 + prefix, "ipv6")
  }
  for (const [network, prefix] of RESERVED_IPV6_CIDRS) {
    blockList.addSubnet(network, prefix, "ipv6")
  }
  return blockList
})()

export const stripIpv6Brackets = (value: string): string =>
  value.startsWith("[") && value.endsWith("]") ? value.slice(1, -1) : value

export const isPrivateIpAddress = (address: string): boolean => {
  const unbracketed = stripIpv6Brackets(address.trim())
  const zoneIndex = unbracketed.indexOf("%")
  const normalized = zoneIndex === -1 ? unbracketed : unbracketed.slice(0, zoneIndex)
  const family = isIP(normalized)
  if (family === 0) return false
  return PRIVATE_IP_BLOCKLIST.check(normalized, family === 4 ? "ipv4" : "ipv6")
}
