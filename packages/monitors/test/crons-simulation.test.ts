import { assert, describe, it } from "@effect/vitest"
import { runSimulations, simulationSeeds } from "@watchpost/testing/simulation"
import { Option } from "effect"

import {
  computeNextCheckin,
  DEFAULT_CHECKIN_MARGIN_MINUTES,
  DEFAULT_FAILURE_THRESHOLD,
  DEFAULT_MAX_RUNTIME_MINUTES,
  DEFAULT_RECOVERY_THRESHOLD,
  DEFAULT_TIMEZONE,
  getNextSchedule,
  getPrevSchedule,
  INTERVAL_UNIT_VALUES,
  normalizeCrontabExpression,
  type CronMonitorConfig,
  type CronSchedule,
  type IntervalUnit,
} from "../src/index.ts"

const TIMEZONES = [
  "UTC",
  "Asia/Shanghai",
  "America/New_York",
  "Europe/Berlin",
  "Australia/Lord_Howe",
] as const

const CRONTABS = [
  "*/5 * * * *",
  "0 * * * *",
  "30 2 * * *",
  "0 0 * * *",
  "0 0 * * 0",
  "15 3 1 * *",
  "0 0 1 1 *",
  "@hourly",
  "@daily",
  "@weekly",
  "@monthly",
  "@yearly",
] as const

const UNIT_LIMITS: Readonly<Record<IntervalUnit, number>> = {
  minute: 90,
  hour: 72,
  day: 60,
  week: 26,
  month: 24,
  year: 5,
}

const randomSchedule = (random: {
  pick: <T>(items: readonly T[]) => T
  nextRange: (min: number, max: number) => number
  nextBool: (probability?: number) => boolean
}): CronSchedule => {
  if (random.nextBool(0.5)) {
    const unit = random.pick(INTERVAL_UNIT_VALUES)
    return { type: "interval", value: random.nextRange(1, UNIT_LIMITS[unit]), unit }
  }
  const normalized = Option.getOrThrow(normalizeCrontabExpression(random.pick(CRONTABS)))
  return { type: "crontab", value: normalized }
}

describe("Cron 调度边界", () => {
  it("UTC 每日 02:30 连续两天各前进 24 小时", () => {
    const schedule: CronSchedule = { type: "crontab", value: "30 2 * * *" }
    const first = getNextSchedule(1_704_067_200, schedule, "UTC")

    assert.strictEqual(first, 1_704_076_200)
    assert.strictEqual(getNextSchedule(first, schedule, "UTC"), 1_704_076_200 + 86_400)
  })
})

describe("Cron 调度确定性模拟", () => {
  it("随机调度连续前推严格递增、分钟对齐且前后互逆", () => {
    runSimulations({
      name: "cron-schedule-progression",
      seeds: simulationSeeds(24),
      startSeconds: 1_600_000_000,
      run: (simulation) => {
        const schedule = randomSchedule(simulation.random)
        const timezone = simulation.random.pick(TIMEZONES)
        simulation.clock.advance(simulation.random.nextRange(0, 365 * 24 * 3600))

        const origin = simulation.clock.nowSeconds()
        let cursor = origin
        simulation.record(`schedule=${JSON.stringify(schedule)} timezone=${timezone}`)

        if (schedule.type === "interval") {
          const backReference = origin - simulation.random.nextRange(1, 86_400)
          const floorOrigin = Math.floor(origin / 60) * 60
          assert.strictEqual(
            getPrevSchedule(origin, backReference, schedule, timezone),
            floorOrigin,
            "参考时间早于起始时间时回推起点不得超出起始分钟",
          )
        }

        for (let step = 0; step < 12; step += 1) {
          const next = getNextSchedule(cursor, schedule, timezone)
          simulation.record(`next ${cursor} -> ${next}`)

          assert.isTrue(Number.isSafeInteger(next), "下次调度时间必须是安全整数")
          assert.strictEqual(next % 60, 0, "下次调度时间必须落在整分钟")
          assert.isAbove(next, cursor, "下次调度时间必须严格晚于参考时间")

          const prev = getPrevSchedule(origin, next, schedule, timezone)
          simulation.record(`prev(${origin}, ${next}) -> ${prev}`)
          assert.isAtMost(prev, cursor, "下次调度时间之前的上一个调度不得晚于当前参考时间")
          assert.isBelow(prev, next, "上一个调度必须严格早于下次调度")
          assert.strictEqual(
            getNextSchedule(prev, schedule, timezone),
            next,
            "从上一个调度前推必须回到同一下次调度",
          )

          const config: CronMonitorConfig = {
            timezone,
            schedule,
            checkin_margin: DEFAULT_CHECKIN_MARGIN_MINUTES,
            max_runtime: DEFAULT_MAX_RUNTIME_MINUTES,
            failure_issue_threshold: DEFAULT_FAILURE_THRESHOLD,
            recovery_threshold: DEFAULT_RECOVERY_THRESHOLD,
          }
          const window = computeNextCheckin(cursor, config)
          assert.strictEqual(window.nextCheckin, next)
          assert.strictEqual(
            window.nextCheckinLatest,
            next + DEFAULT_CHECKIN_MARGIN_MINUTES * 60,
            "签到截止窗口必须等于下次调度加容差",
          )

          simulation.clock.set(next)
          cursor = next
        }
      },
    })
  })

  it("月与年间隔长序列相邻互逆", () => {
    const start = 1_700_000_000
    const floorStart = Math.floor(start / 60) * 60
    for (const unit of ["month", "year"] as const) {
      for (const value of [1, 2, 3, 12]) {
        const schedule: CronSchedule = { type: "interval", value, unit }
        let cursor = start
        for (let step = 0; step < 24; step += 1) {
          const next = getNextSchedule(cursor, schedule, "UTC")
          assert.isAbove(next, cursor, `${unit} ${value} 下一次调度必须前进`)
          const prev = getPrevSchedule(start, next, schedule, "UTC")
          assert.strictEqual(
            prev,
            step === 0 ? floorStart : cursor,
            `${unit} ${value} 第 ${step + 1} 步回推必须回到上一个调度点`,
          )
          cursor = next
        }
      }
    }
  })

  it("各时区每日调度不回退且可逆", () => {
    const schedule: CronSchedule = { type: "crontab", value: "30 2 * * *" }
    for (const timezone of TIMEZONES) {
      let cursor = 1_704_067_200
      for (let day = 0; day < 370; day += 1) {
        const next = getNextSchedule(cursor, schedule, timezone)
        assert.isAbove(next, cursor, `${timezone} 在 ${cursor} 的每日调度必须前进`)
        const prev = getPrevSchedule(cursor, next, schedule, timezone)
        assert.strictEqual(getNextSchedule(prev, schedule, timezone), next)
        cursor = next
      }
    }
  })

  it("非法 crontab 归一化被拒且回退到相邻分钟", () => {
    assert.deepStrictEqual(Option.getOrThrow(normalizeCrontabExpression("@yearly")), "0 0 1 1 *")
    for (const invalid of ["", "* * * *", "* * * * * *", "@unknown", "not a cron"]) {
      assert.isTrue(Option.isNone(normalizeCrontabExpression(invalid)), `应拒绝：${invalid}`)
    }

    const invalidSchedule: CronSchedule = { type: "crontab", value: "not a cron" }
    const reference = 1_700_000_030
    const floorReference = Math.floor(reference / 60) * 60
    assert.strictEqual(
      getNextSchedule(reference, invalidSchedule, "UTC"),
      floorReference + 60,
      "非法 crontab 回退为下一分钟",
    )
    assert.strictEqual(
      getPrevSchedule(reference, reference, invalidSchedule, "UTC"),
      floorReference,
      "非法 crontab 回退为当前分钟",
    )
  })

  it("默认时区配置下下次签到晚于当前", () => {
    const config: CronMonitorConfig = {
      timezone: DEFAULT_TIMEZONE,
      schedule: { type: "interval", value: 1, unit: "day" },
      checkin_margin: DEFAULT_CHECKIN_MARGIN_MINUTES,
      max_runtime: DEFAULT_MAX_RUNTIME_MINUTES,
      failure_issue_threshold: DEFAULT_FAILURE_THRESHOLD,
      recovery_threshold: DEFAULT_RECOVERY_THRESHOLD,
    }
    const window = computeNextCheckin(1_700_000_000, config)
    assert.isAbove(window.nextCheckin, 1_700_000_000)
    assert.isAbove(window.nextCheckinLatest, window.nextCheckin)
  })
})
