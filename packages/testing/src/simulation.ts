const rotl = (value: number, shift: number): number => (value << shift) | (value >>> (32 - shift))

const splitmix32 = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x9e3779b9) >>> 0
    let z = state
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0
    return (z ^ (z >>> 16)) >>> 0
  }
}

export type Prng = {
  readonly nextUint32: () => number
  readonly nextInt: (exclusiveMax: number) => number
  readonly nextRange: (min: number, max: number) => number
  readonly nextBool: (probability?: number) => boolean
  readonly pick: <T>(items: readonly T[]) => T
  readonly nextBytes: (length: number) => Uint8Array
}

export const createPrng = (seed: number): Prng => {
  const init = splitmix32(seed)
  let s0 = init()
  let s1 = init()
  let s2 = init()
  let s3 = init()
  if ((s0 | s1 | s2 | s3) === 0) s0 = 1

  const nextUint32 = (): number => {
    const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0
    const t = (s1 << 9) >>> 0
    s2 ^= s0
    s3 ^= s1
    s1 ^= s2
    s0 ^= s3
    s2 ^= t
    s3 = rotl(s3, 11) >>> 0
    return result
  }

  const nextInt = (exclusiveMax: number): number => {
    if (exclusiveMax <= 1) return 0
    return nextUint32() % exclusiveMax
  }

  const nextRange = (min: number, max: number): number =>
    max <= min ? min : min + nextInt(max - min + 1)

  const nextBool = (probability = 0.5): boolean => nextUint32() / 0x100000000 < probability

  const pick = <T>(items: readonly T[]): T => {
    const item = items[nextInt(items.length)]
    if (item === undefined) throw new Error("Cannot pick from empty array")
    return item
  }

  const nextBytes = (length: number): Uint8Array => {
    const out = new Uint8Array(length)
    for (let i = 0; i < length; i++) out[i] = nextUint32() & 0xff
    return out
  }

  return { nextUint32, nextInt, nextRange, nextBool, pick, nextBytes }
}

export type VirtualClock = {
  readonly nowSeconds: () => number
  readonly set: (epochSeconds: number) => void
  readonly advance: (seconds: number) => void
}

export const createVirtualClock = (startSeconds: number): VirtualClock => {
  let nowSeconds = startSeconds
  return {
    nowSeconds: () => nowSeconds,
    set: (epochSeconds) => {
      nowSeconds = epochSeconds
    },
    advance: (seconds) => {
      nowSeconds += seconds
    },
  }
}

export type Simulation = {
  readonly seed: number
  readonly random: Prng
  readonly clock: VirtualClock
  readonly record: (event: string) => void
}

const formatCause = (cause: unknown): string =>
  cause instanceof Error ? `${cause.message}\n${cause.stack ?? ""}`.trim() : String(cause)

export const simulationSeeds = (count: number, firstSeed = 1): readonly number[] =>
  Array.from({ length: Math.max(0, count) }, (_, index) => firstSeed + index)

export const runSimulations = (options: {
  readonly name: string
  readonly seeds: readonly number[]
  readonly startSeconds: number
  readonly run: (simulation: Simulation) => void
}): void => {
  for (const seed of options.seeds) {
    const trace: string[] = []
    const simulation: Simulation = {
      seed,
      random: createPrng(seed),
      clock: createVirtualClock(options.startSeconds),
      record: (event) => {
        trace.push(`[t=${simulation.clock.nowSeconds()}] ${event}`)
      },
    }
    try {
      options.run(simulation)
    } catch (cause) {
      const events =
        trace.length === 0
          ? "（无）"
          : trace.map((event, index) => `${index + 1}. ${event}`).join("\n")
      throw new Error(
        `确定性模拟失败：${options.name}\nseed=${seed}\n事件轨迹：\n${events}\n原因：${formatCause(cause)}`,
        { cause },
      )
    }
  }
}
