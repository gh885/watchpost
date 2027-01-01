import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { performance } from "node:perf_hooks"
import { Worker } from "node:worker_threads"

import type { Types } from "effect"

import { findFuzzTarget } from "../targets/registry.ts"
import { createWatchdogSlot } from "./slot.ts"
import type { FuzzArtifactRecord, FuzzFailure, FuzzRunConfig, FuzzSummary } from "./target.ts"
import type { WorkerInput } from "./worker.ts"

const WORKER_URL = new URL("./worker.ts", import.meta.url)

const persistFailureArtifact = (
  artifactsDir: string,
  targetName: string,
  seed: number,
  failure: FuzzFailure,
): FuzzArtifactRecord => {
  const dir = join(artifactsDir, targetName)
  mkdirSync(dir, { recursive: true })
  const digest = createHash("sha256").update(failure.minimizedInput).digest("hex").slice(0, 12)
  const prefix = `${failure.kind}-${digest}`
  const originalFile = join(dir, `${prefix}.bin`)
  const minimizedFile = join(dir, `${prefix}.min.bin`)
  const reportFile = join(dir, `${prefix}.json`)

  writeFileSync(originalFile, failure.originalInput)
  writeFileSync(minimizedFile, failure.minimizedInput)
  writeFileSync(
    reportFile,
    `${JSON.stringify(
      {
        target: targetName,
        kind: failure.kind,
        seed,
        iteration: failure.iteration,
        elapsedMs: Number(failure.elapsedMs.toFixed(2)),
        memoryDeltaBytes: failure.memoryDeltaBytes ?? null,
        message: failure.message,
        stack: failure.stack ?? null,
        originalBytes: failure.originalInput.byteLength,
        minimizedBytes: failure.minimizedInput.byteLength,
        minimizedUtf8Preview: new TextDecoder("utf-8", { fatal: false })
          .decode(failure.minimizedInput)
          .slice(0, 500),
      },
      null,
      2,
    )}\n`,
  )

  return {
    target: targetName,
    kind: failure.kind,
    seed,
    iteration: failure.iteration,
    elapsedMs: failure.elapsedMs,
    message: failure.message,
    originalFile,
    minimizedFile,
    reportFile,
    originalBytes: failure.originalInput.byteLength,
    minimizedBytes: failure.minimizedInput.byteLength,
  }
}

type WorkerFatal = {
  readonly fatalError: string
  readonly stack?: string
}

const isWorkerFatal = (value: unknown): value is WorkerFatal =>
  typeof value === "object" && value !== null && "fatalError" in value

export const runFuzzTarget = (config: FuzzRunConfig): Promise<FuzzSummary> => {
  const target = findFuzzTarget(config.targetName)
  if (target === undefined) {
    return Promise.reject(new Error(`未知 fuzz 靶点: ${config.targetName}`))
  }

  const timeoutMs = config.timeoutMs ?? target.timeoutMs
  const hardTimeoutMs = config.hardTimeoutMs ?? Math.max(timeoutMs * 4, 2000)
  const maxInputBytes = config.maxInputBytes ?? target.maxInputBytes
  const reproBytes =
    config.reproFile === undefined ? undefined : new Uint8Array(readFileSync(config.reproFile))
  const slotCapacity = Math.max(maxInputBytes, reproBytes?.byteLength ?? 0, 1024)
  const slot = createWatchdogSlot(slotCapacity)

  const workerData: Types.Mutable<WorkerInput> = {
    targetName: target.name,
    durationSeconds: config.durationSeconds,
    maxRuns: config.maxRuns,
    seed: config.seed,
    timeoutMs,
    maxInputBytes,
    slotBuffer: slot.buffer,
    slotCapacity,
  }
  if (config.corpusDir !== undefined) workerData.corpusDir = config.corpusDir
  if (reproBytes !== undefined) workerData.reproBytes = reproBytes

  return new Promise<FuzzSummary>((resolveSummary, rejectSummary) => {
    const started = performance.now()
    const worker = new Worker(WORKER_URL, { workerData })
    let settled = false

    const finish = (summary: FuzzSummary): void => {
      if (settled) return
      settled = true
      clearInterval(watchdog)
      if (summary.failure === undefined) {
        resolveSummary(summary)
        return
      }
      const artifact = persistFailureArtifact(
        config.artifactsDir,
        target.name,
        config.seed,
        summary.failure,
      )
      resolveSummary({ ...summary, artifact })
    }

    const watchdog = setInterval(
      () => {
        const state = slot.inspect()
        if (!state.running) return
        const stuckMs = Date.now() - state.startMs
        if (stuckMs <= hardTimeoutMs) return
        const failure: FuzzFailure = {
          kind: "hard-timeout",
          message: `单次输入卡死超过硬超时 ${hardTimeoutMs}ms（已运行 ${stuckMs}ms），强制终止 Worker`,
          elapsedMs: stuckMs,
          originalInput: state.payload,
          minimizedInput: state.payload,
          iteration: state.iteration,
        }
        void worker.terminate()
        finish({
          target: target.name,
          seed: config.seed,
          executions: state.iteration,
          corpusSize: 0,
          edgesCovered: 0,
          elapsedMs: performance.now() - started,
          maxInputElapsedMs: stuckMs,
          failure,
        })
      },
      Math.min(Math.max(Math.floor(hardTimeoutMs / 4), 50), 250),
    )

    worker.on("message", (message: FuzzSummary | WorkerFatal) => {
      if (isWorkerFatal(message)) {
        if (settled) return
        settled = true
        clearInterval(watchdog)
        rejectSummary(new Error(message.stack ?? message.fatalError))
        return
      }
      finish(message)
    })

    worker.on("error", (error: Error) => {
      if (settled) return
      settled = true
      clearInterval(watchdog)
      rejectSummary(error)
    })

    worker.on("exit", (code: number) => {
      if (settled) return
      settled = true
      clearInterval(watchdog)
      rejectSummary(new Error(`fuzz worker 非正常退出（exit code ${code}）`))
    })
  })
}
