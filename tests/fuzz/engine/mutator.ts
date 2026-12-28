import type { Prng } from "@watchpost/testing/simulation"

const INTERESTING_8 = [0, 1, 16, 32, 64, 100, 127, 128, 255] as const
const INTERESTING_16 = [0, 1, 128, 255, 256, 512, 1000, 1024, 4096, 32767, 32768, 65535] as const
const INTERESTING_32 = [0, 1, 65535, 65536, 100663045, 2147483647, 2147483648, 4294967295] as const

const clampBytes = (bytes: Uint8Array, maxLength: number): Uint8Array =>
  bytes.byteLength <= maxLength ? bytes : bytes.slice(0, maxLength)

const spliceInsert = (
  source: Uint8Array,
  offset: number,
  insert: Uint8Array,
  maxLength: number,
): Uint8Array => {
  const total = Math.min(source.byteLength + insert.byteLength, maxLength)
  const out = new Uint8Array(total)
  const headLen = Math.min(offset, total)
  out.set(source.subarray(0, headLen), 0)
  const midLen = Math.min(insert.byteLength, total - headLen)
  out.set(insert.subarray(0, midLen), headLen)
  const tailStart = headLen + midLen
  const tailLen = total - tailStart
  if (tailLen > 0) out.set(source.subarray(offset, offset + tailLen), tailStart)
  return out
}

const mutateRandomByte = (
  buf: Uint8Array,
  prng: Prng,
  transform: (current: number) => number,
): Uint8Array => {
  if (buf.byteLength === 0) return prng.nextBytes(1)
  const out = buf.slice()
  const idx = prng.nextInt(out.byteLength)
  out[idx] = transform(out[idx] ?? 0) & 0xff
  return out
}

const bitFlip = (buf: Uint8Array, prng: Prng): Uint8Array =>
  mutateRandomByte(buf, prng, (current) => current ^ (1 << prng.nextInt(8)))

const byteFlip = (buf: Uint8Array, prng: Prng): Uint8Array =>
  mutateRandomByte(buf, prng, () => prng.nextInt(256))

const arithMutate = (buf: Uint8Array, prng: Prng): Uint8Array =>
  mutateRandomByte(buf, prng, (current) => {
    const delta = prng.nextRange(1, 35) * (prng.nextBool() ? 1 : -1)
    return current + delta
  })

const interestingMutate = (buf: Uint8Array, prng: Prng): Uint8Array => {
  if (buf.byteLength === 0) return Uint8Array.of(prng.pick(INTERESTING_8))
  const out = buf.slice()
  const mode = prng.nextInt(3)
  if (mode === 0 || out.byteLength < 2) {
    out[prng.nextInt(out.byteLength)] = prng.pick(INTERESTING_8)
    return out
  }
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
  const littleEndian = prng.nextBool()
  if (mode === 1 || out.byteLength < 4) {
    view.setUint16(prng.nextInt(out.byteLength - 1), prng.pick(INTERESTING_16), littleEndian)
    return out
  }
  view.setUint32(prng.nextInt(out.byteLength - 3), prng.pick(INTERESTING_32), littleEndian)
  return out
}

const deleteChunk = (buf: Uint8Array, prng: Prng): Uint8Array => {
  if (buf.byteLength === 0) return buf
  const start = prng.nextInt(buf.byteLength)
  const maxDel = Math.min(buf.byteLength - start, Math.max(1, Math.floor(buf.byteLength / 2)))
  const count = prng.nextRange(1, maxDel)
  const out = new Uint8Array(buf.byteLength - count)
  out.set(buf.subarray(0, start), 0)
  out.set(buf.subarray(start + count), start)
  return out
}

const insertRandomChunk = (buf: Uint8Array, prng: Prng, maxLength: number): Uint8Array => {
  const count = prng.nextRange(1, Math.min(64, Math.max(1, maxLength - buf.byteLength)))
  const chunk = prng.nextBool(0.35)
    ? new Uint8Array(count).fill(prng.nextInt(256))
    : prng.nextBytes(count)
  return spliceInsert(buf, prng.nextInt(buf.byteLength + 1), chunk, maxLength)
}

const duplicateChunk = (buf: Uint8Array, prng: Prng, maxLength: number): Uint8Array => {
  if (buf.byteLength === 0) return prng.nextBytes(prng.nextRange(1, Math.min(16, maxLength)))
  const start = prng.nextInt(buf.byteLength)
  const chunkLen = prng.nextRange(1, Math.min(buf.byteLength - start, 64))
  const repeats = prng.nextBool(0.25) ? prng.nextRange(4, 32) : prng.nextRange(1, 4)
  const slice = buf.subarray(start, start + chunkLen)
  const expandedLen = Math.min(slice.byteLength * repeats, maxLength)
  const expanded = new Uint8Array(expandedLen)
  for (let offset = 0; offset < expandedLen; offset += slice.byteLength) {
    const remaining = Math.min(slice.byteLength, expandedLen - offset)
    expanded.set(slice.subarray(0, remaining), offset)
  }
  return spliceInsert(buf, prng.nextInt(buf.byteLength + 1), expanded, maxLength)
}

const overwriteChunk = (buf: Uint8Array, prng: Prng): Uint8Array => {
  if (buf.byteLength < 2) return byteFlip(buf, prng)
  const out = buf.slice()
  const len = prng.nextRange(1, Math.min(32, Math.floor(buf.byteLength / 2)))
  const src = prng.nextInt(buf.byteLength - len + 1)
  const dst = prng.nextInt(buf.byteLength - len + 1)
  out.set(buf.subarray(src, src + len), dst)
  return out
}

const injectDictionary = (
  buf: Uint8Array,
  dictionary: readonly Uint8Array[],
  prng: Prng,
  maxLength: number,
): Uint8Array => {
  if (dictionary.length === 0) return insertRandomChunk(buf, prng, maxLength)
  const token = prng.pick(dictionary)
  if (buf.byteLength >= token.byteLength && prng.nextBool(0.45)) {
    const out = buf.slice()
    const offset = prng.nextInt(out.byteLength - token.byteLength + 1)
    out.set(token, offset)
    return out
  }
  return spliceInsert(buf, prng.nextInt(buf.byteLength + 1), token, maxLength)
}

const crossover = (
  buf: Uint8Array,
  corpus: readonly Uint8Array[],
  prng: Prng,
  maxLength: number,
): Uint8Array => {
  if (corpus.length < 2) return duplicateChunk(buf, prng, maxLength)
  const other = prng.pick(corpus)
  if (other.byteLength === 0) return buf
  const splitA = prng.nextInt(buf.byteLength + 1)
  const splitB = prng.nextInt(other.byteLength)
  const tail = other.subarray(splitB)
  const total = Math.min(splitA + tail.byteLength, maxLength)
  const out = new Uint8Array(total)
  const headLen = Math.min(splitA, total)
  out.set(buf.subarray(0, headLen), 0)
  const tailLen = total - headLen
  if (tailLen > 0) out.set(tail.subarray(0, tailLen), headLen)
  return out
}

const applyStep = (
  buf: Uint8Array,
  corpus: readonly Uint8Array[],
  dictionary: readonly Uint8Array[],
  maxLength: number,
  prng: Prng,
): Uint8Array => {
  switch (prng.nextInt(10)) {
    case 0:
      return bitFlip(buf, prng)
    case 1:
      return byteFlip(buf, prng)
    case 2:
      return arithMutate(buf, prng)
    case 3:
      return interestingMutate(buf, prng)
    case 4:
      return deleteChunk(buf, prng)
    case 5:
      return insertRandomChunk(buf, prng, maxLength)
    case 6:
      return duplicateChunk(buf, prng, maxLength)
    case 7:
      return overwriteChunk(buf, prng)
    case 8:
      return injectDictionary(buf, dictionary, prng, maxLength)
    default:
      return crossover(buf, corpus, prng, maxLength)
  }
}

export const mutateInput = (
  base: Uint8Array,
  corpus: readonly Uint8Array[],
  dictionary: readonly Uint8Array[],
  maxLength: number,
  prng: Prng,
): Uint8Array => {
  const steps = prng.nextRange(1, 6)
  let current = clampBytes(base, maxLength)
  for (let step = 0; step < steps; step++) {
    current = applyStep(current, corpus, dictionary, maxLength, prng)
  }
  return clampBytes(current, maxLength)
}
