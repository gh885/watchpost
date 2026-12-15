import { assert, describe, it } from "@effect/vitest"
import { Effect, Option } from "effect"

import {
  prepareReleaseCommits,
  RELEASE_COMMIT_LIMIT,
  type ReleaseCommitInput,
} from "../src/index.ts"

const commit = (
  id: string,
  timestamp: number | undefined,
  overrides: Partial<ReleaseCommitInput> = {},
): ReleaseCommitInput => ({
  id,
  repository: "watchpost/app",
  message: Option.some(`commit ${id}`),
  authorName: Option.some("Ada"),
  authorEmail: Option.some("ada@example.com"),
  committedAt: Option.fromUndefinedOr(timestamp),
  patchSet: [],
  ...overrides,
})

describe("prepareReleaseCommits 提交整理不变量", () => {
  it.effect("按时间倒序排列、缺失时间排最后，过滤忽略标记并按仓库与 SHA 去重", () =>
    Effect.sync(() => {
      const prepared = prepareReleaseCommits([
        commit("old", 100),
        commit("new", 300),
        commit("ignored", 400, { message: Option.some("chore: bump #skipsentry") }),
        commit("same", 200),
        commit("no-time", undefined),
        commit("same", 350),
        commit("other-repo", 250, { repository: "watchpost/other" }),
        commit("same", 240, { repository: "watchpost/other" }),
      ])
      assert.deepStrictEqual(
        prepared.map((item) => [item.id, item.repository]),
        [
          ["same", "watchpost/app"],
          ["new", "watchpost/app"],
          ["other-repo", "watchpost/other"],
          ["same", "watchpost/other"],
          ["old", "watchpost/app"],
          ["no-time", "watchpost/app"],
        ],
      )
    }),
  )

  it.effect("最多保留最新的 1000 条", () =>
    Effect.sync(() => {
      const prepared = prepareReleaseCommits(
        Array.from({ length: RELEASE_COMMIT_LIMIT + 5 }, (_, index) =>
          commit(`c${index}`, index + 1),
        ),
      )
      assert.strictEqual(prepared.length, RELEASE_COMMIT_LIMIT)
      assert.strictEqual(prepared[0]?.id, `c${RELEASE_COMMIT_LIMIT + 4}`)
      assert.strictEqual(prepared.at(-1)?.id, "c5")
    }),
  )
})
