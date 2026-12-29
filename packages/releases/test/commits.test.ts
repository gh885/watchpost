import { assert, describe, it } from "@effect/vitest"
import { Option } from "effect"

import {
  prepareReleaseCommits,
  RELEASE_COMMIT_LIMIT,
  type ReleaseCommitInput,
} from "../src/index.ts"

const commit = (
  id: string,
  timestamp?: number,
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

describe("prepareReleaseCommits 提交整理规则", () => {
  it("按提交时间倒序排列，缺失时间排最后", () => {
    const prepared = prepareReleaseCommits([
      commit("old", 100),
      commit("no-time"),
      commit("new", 300),
      commit("middle", 200),
    ])

    assert.deepStrictEqual(
      prepared.map((item) => item.id),
      ["new", "middle", "old", "no-time"],
    )
  })

  it("包含 #skipsentry 的提交被过滤，不影响其他提交", () => {
    const prepared = prepareReleaseCommits([
      commit("kept", 100),
      commit("ignored", 400, { message: Option.some("chore: bump #skipsentry") }),
    ])

    assert.deepStrictEqual(prepared, [commit("kept", 100)])
  })

  it("同仓库同 SHA 只保留提交时间最新的一条", () => {
    const newest = commit("same", 350, { message: Option.some("newest metadata") })
    const prepared = prepareReleaseCommits([commit("same", 200), newest])

    assert.deepStrictEqual(prepared, [newest])
  })

  it("不同仓库的相同 SHA 独立保留，仍按时间倒序排列", () => {
    const prepared = prepareReleaseCommits([
      commit("same", 200),
      commit("same", 240, { repository: "watchpost/other" }),
    ])

    assert.deepStrictEqual(
      prepared.map((item) => [item.id, item.repository]),
      [
        ["same", "watchpost/other"],
        ["same", "watchpost/app"],
      ],
    )
  })

  it("最多保留最新的 1000 条", () => {
    const prepared = prepareReleaseCommits(
      Array.from({ length: RELEASE_COMMIT_LIMIT + 5 }, (_, index) =>
        commit(`c${index}`, index + 1),
      ),
    )
    assert.strictEqual(prepared.length, RELEASE_COMMIT_LIMIT)
    assert.strictEqual(prepared[0]?.id, `c${RELEASE_COMMIT_LIMIT + 4}`)
    assert.strictEqual(prepared.at(-1)?.id, "c5")
  })
})
