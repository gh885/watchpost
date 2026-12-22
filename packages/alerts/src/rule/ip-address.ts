type Ipv4Octets = readonly [number, number, number, number]

const ipv4ToUint32 = ([a, b, c, d]: Ipv4Octets): number =>
  ((a << 24) | (b << 16) | (c << 8) | d) >>> 0

const cidrEntry = (octets: Ipv4Octets, prefixBits: number) => {
  const mask = (0xffffffff << (32 - prefixBits)) >>> 0
  return { network: (ipv4ToUint32(octets) & mask) >>> 0, mask }
}

const RESERVED_IPV4_CIDRS = [
  cidrEntry([0, 0, 0, 0], 8),
  cidrEntry([10, 0, 0, 0], 8),
  cidrEntry([100, 64, 0, 0], 10),
  cidrEntry([127, 0, 0, 0], 8),
  cidrEntry([169, 254, 0, 0], 16),
  cidrEntry([172, 16, 0, 0], 12),
  cidrEntry([192, 0, 0, 0], 24),
  cidrEntry([192, 0, 2, 0], 24),
  cidrEntry([192, 168, 0, 0], 16),
  cidrEntry([198, 18, 0, 0], 15),
  cidrEntry([198, 51, 100, 0], 24),
  cidrEntry([203, 0, 113, 0], 24),
  cidrEntry([224, 0, 0, 0], 3),
] as const

const IPV4_OCTET_PATTERN = /^\d{1,3}$/u
const IPV6_GROUP_PATTERN = /^[0-9a-fA-F]{1,4}$/u

const parseIpv4 = (host: string): Ipv4Octets | null => {
  const parts = host.split(".")
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!IPV4_OCTET_PATTERN.test(part)) return null
    const value = Number(part)
    if (value < 0 || value > 255) return null
    octets.push(value)
  }
  const [a, b, c, d] = octets
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null
  return [a, b, c, d]
}

const isPrivateIpv4 = (octets: Ipv4Octets): boolean => {
  const value = ipv4ToUint32(octets)
  return RESERVED_IPV4_CIDRS.some(({ network, mask }) => (value & mask) >>> 0 === network)
}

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
      if (!IPV6_GROUP_PATTERN.test(part)) return null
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

const mappedIpv4 = (hi: number, lo: number): Ipv4Octets => [
  (hi >> 8) & 0xff,
  hi & 0xff,
  (lo >> 8) & 0xff,
  lo & 0xff,
]

const areGroupsZero = (groups: readonly number[], start: number, end: number): boolean =>
  groups.slice(start, end).every((group) => group === 0)

const isUnspecifiedOrLoopbackIpv6 = (groups: readonly number[]): boolean =>
  areGroupsZero(groups, 0, 5) &&
  (groups[5] ?? 0) === 0 &&
  (groups[6] ?? 0) === 0 &&
  (groups[7] ?? 0) <= 1

const isMappedPrivateIpv4 = (groups: readonly number[]): boolean => {
  const g5 = groups[5] ?? 0
  return (
    areGroupsZero(groups, 0, 5) &&
    (g5 === 0xffff || g5 === 0) &&
    isPrivateIpv4(mappedIpv4(groups[6] ?? 0, groups[7] ?? 0))
  )
}

const isReservedIpv6Prefix = (groups: readonly number[]): boolean => {
  const g0 = groups[0] ?? 0
  const g1 = groups[1] ?? 0
  return (
    (g0 & 0xfe00) === 0xfc00 ||
    (g0 & 0xffc0) === 0xfe80 ||
    (g0 & 0xff00) === 0xff00 ||
    (g0 === 0x2001 && g1 === 0x0db8)
  )
}

const isNat64PrivateIpv4 = (groups: readonly number[]): boolean =>
  (groups[0] ?? 0) === 0x0064 &&
  (groups[1] ?? 0) === 0xff9b &&
  areGroupsZero(groups, 2, 6) &&
  isPrivateIpv4(mappedIpv4(groups[6] ?? 0, groups[7] ?? 0))

const isPrivateIpv6 = (groups: readonly number[]): boolean =>
  groups.length !== 8 ||
  isUnspecifiedOrLoopbackIpv6(groups) ||
  isMappedPrivateIpv4(groups) ||
  isReservedIpv6Prefix(groups) ||
  isNat64PrivateIpv4(groups)

export const isPrivateIpAddress = (address: string): boolean => {
  const normalized = address.trim().replace(/^\[|\]$/gu, "")
  const ipv4 = parseIpv4(normalized)
  if (ipv4 !== null) return isPrivateIpv4(ipv4)
  const ipv6 = expandIpv6(normalized)
  if (ipv6 !== null) return isPrivateIpv6(ipv6)
  return false
}
