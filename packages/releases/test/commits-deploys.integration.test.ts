import { assert } from "@effect/vitest"
import { groupReleases, issues } from "@watchpost/issues/db/schema"
import { Database, Db, toDate } from "@watchpost/postgres"
import {
  OrganizationIdSchema,
  ProjectIdSchema,
  type OrganizationId,
  type ProjectId,
} from "@watchpost/projects"
import { projects } from "@watchpost/projects/db/schema"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { eq } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { releaseStoreLayer } from "../src/db/index.ts"
import type { ReleaseCommitInput } from "../src/index.ts"
import { ReleaseStore } from "../src/service.ts"
import { commits } from "../src/tables.ts"

const projectId = (value: string): ProjectId =>
  Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)(value))

const orgId = (value: string): OrganizationId =>
  Option.getOrThrow(Schema.decodeOption(OrganizationIdSchema)(value))

const inTx = <A, E>(effect: Effect.Effect<A, E, Db>) =>
  Database.use((database) => database.transaction(effect))

const ORG_A = orgId("019845e1-682f-4b02-a706-3b2422d13c01")
const ORG_B = orgId("019845e1-682f-4b02-a706-3b2422d13c02")

const seedProject = Effect.fnUntraced(function* (
  organization: OrganizationId,
  id: ProjectId,
  slug: string,
) {
  const db = yield* Db
  yield* db.insert(projects).values({ id, organizationId: organization, slug }).pipe(Effect.orDie)
})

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

const ids = (deploys: readonly { readonly id: string }[]) => deploys.map((item) => item.id)

const createdRelease = Effect.fnUntraced(function* (options: {
  readonly organization?: OrganizationId
  readonly version: string
  readonly projectIds: readonly ProjectId[]
  readonly createdAt: number
  readonly url?: Option.Option<string>
  readonly releasedAt?: Option.Option<number>
  readonly status?: Option.Option<"open" | "archived">
}) {
  const store = yield* ReleaseStore
  return yield* inTx(
    store.create({
      organizationId: options.organization ?? ORG_A,
      version: options.version,
      projectIds: options.projectIds,
      url: options.url ?? Option.none(),
      releasedAt: options.releasedAt ?? Option.none(),
      status: options.status ?? Option.none(),
      createdAt: options.createdAt,
    }),
  )
})

withTestPostgresLayer("ReleaseStore 组织级 Release 创建、更新与排序", releaseStoreLayer, (test) => {
  test.effect("创建幂等、更新状态与元信息并追加项目关联", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const [p1, p2] = [projectId("5001"), projectId("5002")]
      yield* seedProject(ORG_A, p1, "web")
      yield* seedProject(ORG_A, p2, "api")

      const created = yield* createdRelease({
        version: "1.0.0",
        projectIds: [p1],
        createdAt: 1_700_100_000,
        url: Option.some("https://example.com/releases/1.0.0"),
      })
      assert.isTrue(created.created)
      assert.deepStrictEqual(
        created.release.projects.map((project) => project.projectId),
        [p1],
      )

      const repeated = yield* createdRelease({
        version: "1.0.0",
        projectIds: [p2],
        createdAt: 1_700_100_100,
        url: Option.some("https://example.com/other"),
        status: Option.some("archived"),
      })
      assert.isFalse(repeated.created)
      assert.strictEqual(repeated.release.status, "archived")
      assert.strictEqual(
        Option.getOrNull(repeated.release.url),
        "https://example.com/releases/1.0.0",
      )
      assert.deepStrictEqual(
        repeated.release.projects.map((project) => project.projectId).toSorted(),
        [p1, p2].toSorted(),
      )

      const updated = yield* inTx(
        store.update(ORG_A, "1.0.0", {
          url: Option.none(),
          releasedAt: Option.some(1_700_100_200),
          status: Option.some("open"),
        }),
      )
      assert.isTrue(Option.isSome(updated))
      if (Option.isSome(updated)) {
        assert.strictEqual(updated.value.status, "open")
        assert.strictEqual(Option.getOrNull(updated.value.releasedAt), 1_700_100_200)
        assert.strictEqual(updated.value.createdAt, 1_700_100_000)
      }
      const detail = yield* store.detail(p1, "1.0.0")
      assert.strictEqual(
        detail.pipe(
          Option.map((item) => item.commit_count),
          Option.getOrNull,
        ),
        0,
      )
      assert.strictEqual(
        detail.pipe(
          Option.map((item) => item.deploy_count),
          Option.getOrNull,
        ),
        0,
      )
      assert.isTrue(
        Option.isNone(
          yield* inTx(
            store.update(ORG_B, "1.0.0", {
              url: Option.none(),
              releasedAt: Option.none(),
              status: Option.none(),
            }),
          ),
        ),
      )
    }),
  )

  test.effect("列表按 coalesce(released_at, created_at) 倒序游标分页且跨组织隔离", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const p1 = projectId("5011")
      const pOther = projectId("5021")
      yield* seedProject(ORG_A, p1, "web")
      yield* seedProject(ORG_B, pOther, "web")

      yield* createdRelease({ version: "v1", projectIds: [p1], createdAt: 1_700_000_100 })
      yield* createdRelease({
        version: "v2",
        projectIds: [p1],
        createdAt: 1_700_000_200,
        releasedAt: Option.some(1_700_000_900),
      })
      yield* createdRelease({ version: "v3", projectIds: [p1], createdAt: 1_700_000_300 })
      yield* createdRelease({
        organization: ORG_B,
        version: "v1",
        projectIds: [pOther],
        createdAt: 1_700_000_100,
        releasedAt: Option.some(1_700_000_950),
      })

      const versions: string[] = []
      let cursor: Option.Option<{ readonly timestamp: number; readonly id: string }> = Option.none()
      for (let guard = 0; guard < 10; guard += 1) {
        const page = yield* store.list({ projectId: p1, query: Option.none(), cursor, limit: 2 })
        versions.push(...page.releases.map((release) => release.version))
        if (Option.isNone(page.nextCursor)) break
        cursor = page.nextCursor
      }
      assert.deepStrictEqual(versions, ["v2", "v3", "v1"])
    }),
  )
})

withTestPostgresLayer("ReleaseStore 提交与部署关联不变量", releaseStoreLayer, (test) => {
  test.effect("设置提交整理顺序、替换旧关联、保留共享提交元信息并支持清空", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const db = yield* Db
      const p1 = projectId("5101")
      yield* seedProject(ORG_A, p1, "web")
      const created = yield* createdRelease({
        version: "2.0.0",
        projectIds: [p1],
        createdAt: 1_700_200_000,
      })

      yield* inTx(
        store.setCommits(created.release.id, [
          commit("aaa", 1_700_200_100, {
            patchSet: [
              { path: "src/a.ts", type: "M" },
              { path: "src/b.ts", type: "A" },
            ],
          }),
          commit("bbb", 1_700_200_300, {
            message: Option.some("fix: crash\n\nbody"),
            patchSet: [{ path: "src/a.ts", type: "D" }],
          }),
          commit("ignored", 1_700_200_400, { message: Option.some("skip #skipsentry") }),
          commit("bbb", 1_700_200_200, { repository: "watchpost/other" }),
          commit("ccc", undefined, { authorName: Option.none(), authorEmail: Option.none() }),
        ]),
      )

      const listed = yield* store.commitsForRelease(created.release.id)
      assert.deepStrictEqual(
        listed.map((item) => [item.id, item.repository]),
        [
          ["bbb", "watchpost/app"],
          ["bbb", "watchpost/other"],
          ["aaa", "watchpost/app"],
          ["ccc", "watchpost/app"],
        ],
      )
      assert.isTrue(Option.isNone(listed[3]?.committed_at ?? Option.some(0)))
      const files = yield* store.fileChangesForRelease(created.release.id)
      assert.deepStrictEqual(
        files.map((file) => [file.filename, file.type, file.commit_id]),
        [
          ["src/a.ts", "D", "bbb"],
          ["src/a.ts", "M", "aaa"],
          ["src/b.ts", "A", "aaa"],
        ],
      )

      yield* inTx(
        store.setCommits(created.release.id, [
          commit("bbb", undefined, {
            message: Option.none(),
            authorName: Option.none(),
            authorEmail: Option.some("new@example.com"),
          }),
          commit("ddd", 1_700_200_500),
        ]),
      )
      const replaced = yield* store.commitsForRelease(created.release.id)
      assert.deepStrictEqual(
        replaced.map((item) => item.id),
        ["ddd", "bbb"],
      )
      const kept = replaced.find((item) => item.id === "bbb")
      assert.strictEqual(Option.getOrNull(kept?.message ?? Option.none()), "fix: crash\n\nbody")
      assert.strictEqual(Option.getOrNull(kept?.author_name ?? Option.none()), "Ada")
      assert.strictEqual(Option.getOrNull(kept?.author_email ?? Option.none()), "new@example.com")
      assert.strictEqual(Option.getOrNull(kept?.committed_at ?? Option.none()), 1_700_200_300)

      yield* inTx(store.clearCommits(created.release.id))
      assert.strictEqual((yield* store.commitsForRelease(created.release.id)).length, 0)
      assert.strictEqual((yield* db.select().from(commits).pipe(Effect.orDie)).length, 5)
    }),
  )

  test.effect("部署按项目与环境维护最近部署，默认覆盖全部项目并计入摘要", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const [p1, p2] = [projectId("5201"), projectId("5202")]
      yield* seedProject(ORG_A, p1, "web")
      yield* seedProject(ORG_A, p2, "api")
      const created = yield* createdRelease({
        version: "3.0.0",
        projectIds: [p1, p2],
        createdAt: 1_700_300_000,
      })
      const deploy = (projectIds: readonly ProjectId[], environment: string, finished: number) =>
        inTx(
          store.createDeploy({
            releaseId: created.release.id,
            organizationId: ORG_A,
            projectIds,
            environment,
            name: Option.none(),
            url: Option.none(),
            dateStarted: Option.none(),
            dateFinished: finished,
          }),
        )
      const first = yield* deploy([p1], "production", 1_700_300_100)
      const second = yield* deploy([p1, p2], "production", 1_700_300_200)
      const staging = yield* deploy([p1], "staging", 1_700_300_300)

      assert.deepStrictEqual(
        ids(yield* store.deploysForRelease(created.release.id, Option.none())),
        [staging.id, second.id, first.id],
      )
      assert.deepStrictEqual(
        ids(yield* store.deploysForRelease(created.release.id, Option.some(p1))),
        [staging.id, second.id],
      )
      assert.deepStrictEqual(
        ids(yield* store.deploysForRelease(created.release.id, Option.some(p2))),
        [second.id],
      )
      assert.strictEqual(
        (yield* store.detail(p1, "3.0.0")).pipe(
          Option.map((item) => item.deploy_count),
          Option.getOrNull,
        ),
        3,
      )
    }),
  )

  test.effect("previousWithCommits 取同项目不晚于目标时间且有提交的最近 Release", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const [p1, p2] = [projectId("5301"), projectId("5302")]
      yield* seedProject(ORG_A, p1, "web")
      yield* seedProject(ORG_A, p2, "api")
      const v1 = yield* createdRelease({
        version: "v1",
        projectIds: [p1],
        createdAt: 1_700_400_000,
      })
      yield* createdRelease({ version: "v2", projectIds: [p1], createdAt: 1_700_400_100 })
      yield* createdRelease({ version: "v3", projectIds: [p1], createdAt: 1_700_400_200 })
      const other = yield* createdRelease({
        version: "other",
        projectIds: [p2],
        createdAt: 1_700_400_150,
      })

      yield* inTx(store.setCommits(v1.release.id, [commit("one", 1_700_400_010)]))
      yield* inTx(store.setCommits(other.release.id, [commit("other", 1_700_400_160)]))
      const firstPrevious = yield* store.previousWithCommits(ORG_A, "v3")
      assert.strictEqual(
        firstPrevious.pipe(
          Option.map((item) => item.version),
          Option.getOrNull,
        ),
        "v1",
      )

      const v2 = yield* store.organizationRelease(ORG_A, "v2")
      if (Option.isNone(v2)) assert.fail("v2 不存在")
      yield* inTx(
        store.update(ORG_A, "v2", {
          url: Option.none(),
          releasedAt: Option.some(1_700_400_150),
          status: Option.none(),
        }),
      )
      yield* inTx(store.setCommits(v2.value.id, [commit("two", 1_700_400_200)]))
      const previous = yield* store.previousWithCommits(ORG_A, "v3")
      assert.strictEqual(
        previous.pipe(
          Option.map((item) => item.version),
          Option.getOrNull,
        ),
        "v2",
      )
    }),
  )

  test.effect("未解决 Issue 关联的 Release 不可删，已解决后可删并清理关联", () =>
    Effect.gen(function* () {
      const store = yield* ReleaseStore
      const db = yield* Db
      const p1 = projectId("5401")
      yield* seedProject(ORG_A, p1, "web")
      const created = yield* createdRelease({
        version: "4.0.0",
        projectIds: [p1],
        createdAt: 1_700_500_000,
      })
      yield* inTx(store.setCommits(created.release.id, [commit("kept", 1_700_500_010)]))

      const insertedIssues = yield* db
        .insert(issues)
        .values({
          projectId: p1,
          type: "error",
          title: "Error: guard",
          firstSeen: toDate(1_700_500_000),
          lastSeen: toDate(1_700_500_000),
          representativeEventId: "00000000000000000000000000000001",
        })
        .returning({ id: issues.id })
        .pipe(Effect.orDie)
      const issueId = insertedIssues[0]?.id
      if (issueId === undefined) assert.fail("Issue 写入失败")
      yield* db
        .insert(groupReleases)
        .values({
          issueId,
          releaseId: created.release.id,
          environment: "production",
          firstSeen: toDate(1_700_500_000),
          lastSeen: toDate(1_700_500_000),
        })
        .pipe(Effect.orDie)

      assert.strictEqual(yield* inTx(store.delete(ORG_A, "4.0.0")), "unsafe")
      yield* db
        .update(issues)
        .set({ status: "resolved" })
        .where(eq(issues.id, issueId))
        .pipe(Effect.orDie)
      assert.strictEqual(yield* inTx(store.delete(ORG_A, "4.0.0")), "deleted")
      assert.strictEqual(yield* inTx(store.delete(ORG_A, "4.0.0")), "missing")
      assert.strictEqual(
        (yield* db
          .select()
          .from(groupReleases)
          .where(eq(groupReleases.issueId, issueId))
          .pipe(Effect.orDie)).length,
        0,
      )
      assert.strictEqual((yield* db.select().from(commits).pipe(Effect.orDie)).length, 1)
    }),
  )
})
