import { randomInt } from "node:crypto"
import { parseArgs } from "node:util"

import type { Types } from "effect"

import { runFuzzTarget } from "./engine/runner.ts"
import type { FuzzRunConfig, FuzzSummary } from "./engine/target.ts"
import { findFuzzTarget, FUZZ_TARGETS } from "./targets/registry.ts"

const write = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

const writeError = (line: string): void => {
  process.stderr.write(`${line}\n`)
}

const parsePositiveNumber = (raw: string | undefined, fallback: number, label: string): number => {
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`参数 ${label} 必须是正数，收到: ${raw}`)
  }
  return value
}

const parseNonNegativeInt = (raw: string | undefined, fallback: number, label: string): number => {
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`参数 ${label} 必须是非负整数，收到: ${raw}`)
  }
  return value
}

const printUsage = (): void => {
  write("用法: node tests/fuzz/cli.ts [选项]")
  write("  --target <name|all>     指定靶点（默认 all）")
  write("  --duration <seconds>    每个靶点运行秒数（默认 10，--smoke 模式默认 2）")
  write("  --runs <count>          最大执行次数（0 表示不限，按 duration 截止）")
  write("  --seed <uint32>         随机种子（用于确定性复现）")
  write("  --timeout-ms <ms>       覆盖单输入软超时阈值")
  write("  --max-bytes <bytes>     覆盖单输入最大字节数")
  write("  --corpus <dir>          持久化语料根目录（可选）")
  write("  --artifacts-dir <dir>   崩溃样本输出目录（默认 test-results/fuzz）")
  write("  --repro <file>          回放单个崩溃样本（需指定具体 --target）")
  write("  --smoke                 快速烟雾模式（回放全部种子 + 2 秒覆盖率变异）")
  write("  --list                  列出全部可用靶点")
}

const formatSummary = (summary: FuzzSummary): void => {
  const rate =
    summary.elapsedMs > 0 ? Math.round((summary.executions * 1000) / summary.elapsedMs) : 0
  if (summary.failure === undefined) {
    write(
      `[PASS] ${summary.target} | runs=${summary.executions} (${rate}/s) | corpus=${summary.corpusSize} | edges=${summary.edgesCovered} | max=${summary.maxInputElapsedMs.toFixed(1)}ms | seed=${summary.seed}`,
    )
    return
  }
  writeError(
    `[FAIL] ${summary.target} | kind=${summary.failure.kind} | iter=${summary.failure.iteration} | elapsed=${summary.failure.elapsedMs.toFixed(1)}ms | seed=${summary.seed}`,
  )
  writeError(`       reason: ${summary.failure.message}`)
  if (summary.artifact !== undefined) {
    writeError(
      `       minimized: ${summary.artifact.minimizedFile} (${summary.artifact.originalBytes}B -> ${summary.artifact.minimizedBytes}B)`,
    )
    writeError(`       report:    ${summary.artifact.reportFile}`)
    writeError(
      `       repro:     node tests/fuzz/cli.ts --target ${summary.target} --repro "${summary.artifact.minimizedFile}"`,
    )
  }
}

const resolveTargets = (targetArg: string): readonly string[] => {
  if (targetArg === "all") return FUZZ_TARGETS.map((target) => target.name)
  const target = findFuzzTarget(targetArg)
  if (target === undefined) {
    const names = FUZZ_TARGETS.map((item) => item.name).join(", ")
    throw new Error(`未知靶点 "${targetArg}"，可用靶点: ${names}`)
  }
  return [target.name]
}

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    options: {
      target: { type: "string", default: "all" },
      duration: { type: "string" },
      runs: { type: "string" },
      seed: { type: "string" },
      "timeout-ms": { type: "string" },
      "max-bytes": { type: "string" },
      corpus: { type: "string" },
      "artifacts-dir": { type: "string", default: "test-results/fuzz" },
      repro: { type: "string" },
      smoke: { type: "boolean", default: false },
      list: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  })

  if (values.help) {
    printUsage()
    return
  }

  if (values.list) {
    for (const target of FUZZ_TARGETS) {
      write(`${target.name.padEnd(18)} ${target.description}`)
    }
    return
  }

  const targetNames = resolveTargets(values.target)
  if (values.repro !== undefined && targetNames.length !== 1) {
    throw new Error("--repro 模式必须通过 --target 指定单个靶点")
  }

  const defaultDuration = values.smoke ? 2 : 10
  const durationSeconds = parsePositiveNumber(values.duration, defaultDuration, "--duration")
  const maxRuns = parseNonNegativeInt(values.runs, values.smoke ? 400 : 0, "--runs")
  const baseSeed = parseNonNegativeInt(values.seed, randomInt(1, 0x7fffffff), "--seed")
  const timeoutMs =
    values["timeout-ms"] === undefined
      ? undefined
      : parsePositiveNumber(values["timeout-ms"], 150, "--timeout-ms")
  const maxInputBytes =
    values["max-bytes"] === undefined
      ? undefined
      : parseNonNegativeInt(values["max-bytes"], 65_536, "--max-bytes")

  let failed = false
  for (const [index, targetName] of targetNames.entries()) {
    const config: Types.Mutable<FuzzRunConfig> = {
      targetName,
      durationSeconds,
      maxRuns,
      seed: (baseSeed + index) >>> 0,
      artifactsDir: values["artifacts-dir"],
    }
    if (timeoutMs !== undefined) config.timeoutMs = timeoutMs
    if (maxInputBytes !== undefined) config.maxInputBytes = maxInputBytes
    if (values.corpus !== undefined) config.corpusDir = `${values.corpus}/${targetName}`
    if (values.repro !== undefined) config.reproFile = values.repro
    const summary = await runFuzzTarget(config)
    formatSummary(summary)
    if (summary.failure !== undefined) failed = true
  }

  if (failed) process.exitCode = 1
}

void main().catch((error: unknown) => {
  writeError(error instanceof Error ? (error.stack ?? error.message) : String(error))
  process.exitCode = 1
})
