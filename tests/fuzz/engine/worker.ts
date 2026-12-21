import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { performance } from "node:perf_hooks"
import { parentPort, workerData } from "node:worker_threads"

import { findFuzzTarget } from "../targets/registry.ts"
import { createCoverageTracker } from "./coverage.ts"
import { minimizeInput } from "./minimizer.ts"
import { mutateInput } from "./mutator.ts"
import { createPrng } from "./prng.ts"
import { attachWatchdogSlot } from "./slot.ts"
import type { FuzzFailure, FuzzSummary, FuzzTarget } from "./target.ts"

export type WorkerInput = {
  readonly targetName: string
  readonly durationSeconds: number
  readonly maxRuns: number
  readonly seed: number
  readonly timeoutMs: number
  readonly maxInputBytes: number
  readonly corpusDir?: string
  readonly reproBytes?: Uint8Array
  readonly slotBuffer: SharedArrayBuffer
  readonly slotCapacity: number
}

const MAX_CORPUS_SIZE = 512

const hashBytes = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex")

const loadExternalCorpus = (dir: string | undefined, maxBytes: number): readonly Uint8Array[] => {
  if (dir === undefined || !existsSync(dir)) return []
  const items: Uint8Array[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (!statSync(full).isFile()) continue
    const data = new Uint8Array(readFileSync(full))
    if (data.byteLength <= maxBytes) items.push(data)
  }
  return items
}

const saveCorpusEntry = (dir: string | undefined, hash: string, bytes: Uint8Array): void => {
  if (dir === undefined) return
  mkdirSync(dir, { recursive: true })
  const file = join(dir, hash.slice(0, 16))
  if (!existsSync(file)) writeFileSync(file, bytes)
}

const formatError = (error: unknown): { readonly message: string; readonly stack?: string } => {
  if (error instanceof Error) {
    return error.stack === undefined
      ? { message: error.message }
      : { message: error.message, stack: error.stack }
  }
  return { message: String(error) }
}

const currentMemoryBytes = (): number => {
  const usage = process.memoryUsage()
  return usage.heapUsed + usage.arrayBuffers
}

type SingleAttempt =
  | { readonly ok: true; readonly elapsedMs: number }
  | {
      readonly ok: false
      readonly kind: "exception" | "timeout" | "memory"
      readonly message: string
      readonly stack?: string
      readonly elapsedMs: number
      readonly memoryDeltaBytes?: number
    }

const executeOnce = async (
  target: FuzzTarget,
  input: Uint8Array,
  timeoutMs: number,
): Promise<SingleAttempt> => {
  const memBefore = target.maxMemoryDeltaBytes === undefined ? 0 : currentMemoryBytes()
  const start = performance.now()
  try {
    await target.run(input)
  } catch (error) {
    const elapsedMs = performance.now() - start
    const formatted = formatError(error)
    return {
      ok: false,
      kind: "exception",
      message: formatted.message,
      ...(formatted.stack === undefined ? {} : { stack: formatted.stack }),
      elapsedMs,
    }
  }
  const elapsedMs = performance.now() - start
  if (elapsedMs > timeoutMs) {
    return {
      ok: false,
      kind: "timeout",
      message: `单次输入耗时 ${elapsedMs.toFixed(1)}ms 超过阈值 ${timeoutMs}ms`,
      elapsedMs,
    }
  }
  if (target.maxMemoryDeltaBytes !== undefined) {
    const delta = currentMemoryBytes() - memBefore
    if (delta > target.maxMemoryDeltaBytes) {
      return {
        ok: false,
        kind: "memory",
        message: `单次输入内存增量 ${delta}B 超过阈值 ${target.maxMemoryDeltaBytes}B`,
        elapsedMs,
        memoryDeltaBytes: delta,
      }
    }
  }
  return { ok: true, elapsedMs }
}

const verifyFailure = async (
  target: FuzzTarget,
  input: Uint8Array,
  timeoutMs: number,
  initial: Extract<SingleAttempt, { readonly ok: false }>,
): Promise<Extract<SingleAttempt, { readonly ok: false }> | null> => {
  if (initial.kind === "exception") return initial
  const confirm = await executeOnce(target, input, timeoutMs)
  return confirm.ok ? null : confirm
}

const buildFailure = async (
  target: FuzzTarget,
  input: Uint8Array,
  timeoutMs: number,
  iteration: number,
  confirmed: Extract<SingleAttempt, { readonly ok: false }>,
): Promise<FuzzFailure> => {
  const minimized = await minimizeInput(
    input,
    async (candidate) => {
      const check = await executeOnce(target, candidate, timeoutMs)
      return !check.ok && check.kind === confirmed.kind
    },
    confirmed.kind === "exception" ? 120 : 40,
  )
  return {
    kind: confirmed.kind,
    message: confirmed.message,
    ...(confirmed.stack === undefined ? {} : { stack: confirmed.stack }),
    elapsedMs: confirmed.elapsedMs,
    ...(confirmed.memoryDeltaBytes === undefined
      ? {}
      : { memoryDeltaBytes: confirmed.memoryDeltaBytes }),
    originalInput: input,
    minimizedInput: minimized,
    iteration,
  }
}

const selectBase = (
  corpus: readonly Uint8Array[],
  prng: ReturnType<typeof createPrng>,
): Uint8Array => {
  if (corpus.length === 0) return new Uint8Array(0)
  if (corpus.length > 32 && prng.nextBool(0.5)) {
    const start = corpus.length - 32
    return corpus[start + prng.nextInt(32)] ?? corpus[0] ?? new Uint8Array(0)
  }
  return prng.pick(corpus)
}

const runRepro = async (
  target: FuzzTarget,
  config: WorkerInput,
  reproBytes: Uint8Array,
): Promise<FuzzSummary> => {
  const slot = attachWatchdogSlot(config.slotBuffer, config.slotCapacity)
  const started = performance.now()
  slot.begin(1, reproBytes, Date.now())
  const attempt = await executeOnce(target, reproBytes, config.timeoutMs)
  slot.end()
  const elapsedMs = performance.now() - started
  if (attempt.ok) {
    return {
      target: target.name,
      seed: config.seed,
      executions: 1,
      corpusSize: 1,
      edgesCovered: 0,
      elapsedMs,
      maxInputElapsedMs: attempt.elapsedMs,
    }
  }
  return {
    target: target.name,
    seed: config.seed,
    executions: 1,
    corpusSize: 1,
    edgesCovered: 0,
    elapsedMs,
    maxInputElapsedMs: attempt.elapsedMs,
    failure: {
      kind: attempt.kind,
      message: attempt.message,
      ...(attempt.stack === undefined ? {} : { stack: attempt.stack }),
      elapsedMs: attempt.elapsedMs,
      ...(attempt.memoryDeltaBytes === undefined
        ? {}
        : { memoryDeltaBytes: attempt.memoryDeltaBytes }),
      originalInput: reproBytes,
      minimizedInput: reproBytes,
      iteration: 1,
    },
  }
}

const runFuzzLoop = async (target: FuzzTarget, config: WorkerInput): Promise<FuzzSummary> => {
  const slot = attachWatchdogSlot(config.slotBuffer, config.slotCapacity)
  const prng = createPrng(config.seed)
  const tracker = await createCoverageTracker(target.scopePrefixes)
  const corpus: Uint8Array[] = []
  const seenHashes = new Set<string>()
  const started = performance.now()
  const deadline = started + config.durationSeconds * 1000
  let executions = 0
  let maxInputElapsedMs = 0

  const addToCorpus = (bytes: Uint8Array, persist: boolean): void => {
    const hash = hashBytes(bytes)
    if (seenHashes.has(hash)) return
    seenHashes.add(hash)
    if (corpus.length < MAX_CORPUS_SIZE) {
      corpus.push(bytes)
    } else {
      corpus[prng.nextInt(corpus.length)] = bytes
    }
    if (persist) saveCorpusEntry(config.corpusDir, hash, bytes)
  }

  try {
    const initialSeeds = [
      ...target.seeds(),
      ...loadExternalCorpus(config.corpusDir, config.maxInputBytes),
    ]

    for (const seedInput of initialSeeds) {
      const clamped =
        seedInput.byteLength <= config.maxInputBytes
          ? seedInput
          : seedInput.subarray(0, config.maxInputBytes)
      executions += 1
      slot.begin(executions, clamped, Date.now())
      const attempt = await executeOnce(target, clamped, config.timeoutMs)
      slot.end()
      maxInputElapsedMs = Math.max(maxInputElapsedMs, attempt.elapsedMs)
      if (!attempt.ok) {
        const confirmed = await verifyFailure(target, clamped, config.timeoutMs, attempt)
        if (confirmed !== null) {
          const failure = await buildFailure(
            target,
            clamped,
            config.timeoutMs,
            executions,
            confirmed,
          )
          return {
            target: target.name,
            seed: config.seed,
            executions,
            corpusSize: corpus.length,
            edgesCovered: tracker.totalEdges(),
            elapsedMs: performance.now() - started,
            maxInputElapsedMs,
            failure,
          }
        }
      }
      await tracker.sample()
      addToCorpus(clamped, false)
    }

    if (corpus.length === 0) addToCorpus(new Uint8Array(0), false)

    while (performance.now() < deadline && (config.maxRuns <= 0 || executions < config.maxRuns)) {
      const base = selectBase(corpus, prng)
      const candidate = mutateInput(base, corpus, target.dictionary, config.maxInputBytes, prng)
      executions += 1
      slot.begin(executions, candidate, Date.now())
      const attempt = await executeOnce(target, candidate, config.timeoutMs)
      slot.end()
      maxInputElapsedMs = Math.max(maxInputElapsedMs, attempt.elapsedMs)
      if (!attempt.ok) {
        const confirmed = await verifyFailure(target, candidate, config.timeoutMs, attempt)
        if (confirmed !== null) {
          const failure = await buildFailure(
            target,
            candidate,
            config.timeoutMs,
            executions,
            confirmed,
          )
          return {
            target: target.name,
            seed: config.seed,
            executions,
            corpusSize: corpus.length,
            edgesCovered: tracker.totalEdges(),
            elapsedMs: performance.now() - started,
            maxInputElapsedMs,
            failure,
          }
        }
      }
      const coverage = await tracker.sample()
      if (coverage.newEdges > 0) {
        addToCorpus(candidate, true)
      }
    }

    return {
      target: target.name,
      seed: config.seed,
      executions,
      corpusSize: corpus.length,
      edgesCovered: tracker.totalEdges(),
      elapsedMs: performance.now() - started,
      maxInputElapsedMs,
    }
  } finally {
    slot.end()
    await tracker.close()
  }
}

const isWorkerInput = (value: unknown): value is WorkerInput =>
  typeof value === "object" &&
  value !== null &&
  "targetName" in value &&
  typeof value.targetName === "string" &&
  "durationSeconds" in value &&
  typeof value.durationSeconds === "number" &&
  "maxRuns" in value &&
  typeof value.maxRuns === "number" &&
  "seed" in value &&
  typeof value.seed === "number" &&
  "timeoutMs" in value &&
  typeof value.timeoutMs === "number" &&
  "maxInputBytes" in value &&
  typeof value.maxInputBytes === "number" &&
  "slotBuffer" in value &&
  value.slotBuffer instanceof SharedArrayBuffer &&
  "slotCapacity" in value &&
  typeof value.slotCapacity === "number"

const main = async (): Promise<void> => {
  const port = parentPort
  if (port === null) throw new Error("fuzz worker 必须在 worker_threads 内运行")
  const raw: unknown = workerData
  if (!isWorkerInput(raw)) throw new Error("fuzz worker 参数格式非法")
  const target = findFuzzTarget(raw.targetName)
  if (target === undefined) throw new Error(`未知 fuzz 靶点: ${raw.targetName}`)
  const summary =
    raw.reproBytes === undefined
      ? await runFuzzLoop(target, raw)
      : await runRepro(target, raw, raw.reproBytes)
  port.postMessage(summary)
}

void main().catch((error: unknown) => {
  const formatted = formatError(error)
  parentPort?.postMessage({ fatalError: formatted.message, stack: formatted.stack })
})
