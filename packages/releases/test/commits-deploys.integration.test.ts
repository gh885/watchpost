import { assert, describe } from "@effect/vitest"
import { groupHashes, groupReleases, issues } from "@watchpost/issues/db"
import { Db, toDate } from "@watchpost/postgres"
import { projects } from "@watchpost/projects/db"
import { collectCursorPages, expectSome, makeDecoder } from "@watchpost/testing/effect"
import { inTx, withTestPostgresLayer } from "@watchpost/testing/postgres"
import {
  type Cursor,
  OrganizationIdSchema,
  ProjectIdSchema,
  type OrganizationId,
  type ProjectId,
} from "@watchpost/wire"
import { eq } from "drizzle-orm"
import { Effect, Option } from "effect"

import { ReleaseStore } from "../src/db.ts"
import type { ReleaseCommitInput, ReleaseStatus } from "../src/index.ts"
import { commits } from "../src/schema.ts"

const projectId = makeDecoder(ProjectIdSchema)
const orgId = makeDecoder(OrganizationIdSchema)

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

const ids = (deploys: readonly { readonly id: string }[]) => deploys.map((item) => item.id)

const createdRelease = Effect.fnUntraced(function* (options: {
  readonly organization?: OrganizationId
  readonly version: string
  readonly projectIds: readonly ProjectId[]
  readonly createdAt: number
  readonly url?: string
  readonly releasedAt?: number
  readonly status?: ReleaseStatus
}) {
  const store = yield* ReleaseStore
  return yield* inTx(
    store.create({
      organizationId: options.organization ?? ORG_A,
      version: options.version,
      projectIds: options.projectIds,
      url: Option.fromUndefinedOr(options.url),
      releasedAt: Option.fromUndefinedOr(options.releasedAt),
      status: Option.fromUndefinedOr(options.status),
      createdAt: options.createdAt,
    }),
  )
})

withTestPostgresLayer("ReleaseStore 组织级管理、提交与部署不变量", ReleaseStore.layer, (test) => {
  describe("创建、更新与排序", () => {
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
          url: "https://example.com/releases/1.0.0",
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
          url: "https://example.com/other",
          status: "archived",
        })
        assert.isFalse(repeated.created)
        assert.strictEqual(repeated.release.status, "archived")
        assert.deepStrictEqual(
          repeated.release.url,
          Option.some("https://example.com/releases/1.0.0"),
        )
        assert.deepStrictEqual(
          repeated.release.projects.map((project) => project.projectId).toSorted(),
          [p1, p2].toSorted(),
        )

        const updated = expectSome(
          yield* inTx(
            store.update(ORG_A, "1.0.0", {
              url: Option.none(),
              releasedAt: Option.some(1_700_100_200),
              status: Option.some("open"),
            }),
          ),
        )
        assert.strictEqual(updated.status, "open")
        assert.deepStrictEqual(updated.releasedAt, Option.some(1_700_100_200))
        assert.strictEqual(updated.createdAt, 1_700_100_000)

        const detail = expectSome(yield* store.detail(p1, "1.0.0"))
        assert.strictEqual(detail.commit_count, 0)
        assert.strictEqual(detail.deploy_count, 0)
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
          releasedAt: 1_700_000_900,
        })
        yield* createdRelease({ version: "v3", projectIds: [p1], createdAt: 1_700_000_300 })
        yield* createdRelease({
          organization: ORG_B,
          version: "v1",
          projectIds: [pOther],
          createdAt: 1_700_000_100,
          releasedAt: 1_700_000_950,
        })

        const paged = yield* collectCursorPages((cursor: Option.Option<Cursor>) =>
          Effect.map(
            store.list({ projectId: p1, query: Option.none(), cursor, limit: 2 }),
            (page) => ({ items: page.releases, nextCursor: page.nextCursor }),
          ),
        )
        assert.deepStrictEqual(
          paged.map((release) => release.version),
          ["v2", "v3", "v1"],
        )
      }),
    )
  })

  describe("提交与部署关联", () => {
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
        const lastCommit = listed[3]
        assert.isDefined(lastCommit)
        assert.deepStrictEqual(lastCommit.committed_at, Option.none())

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
        assert.isDefined(kept)
        assert.deepStrictEqual(kept.message, Option.some("fix: crash\n\nbody"))
        assert.deepStrictEqual(kept.author_name, Option.some("Ada"))
        assert.deepStrictEqual(kept.author_email, Option.some("new@example.com"))
        assert.deepStrictEqual(kept.committed_at, Option.some(1_700_200_300))

        yield* inTx(store.setCommits(created.release.id, []))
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
        assert.strictEqual(expectSome(yield* store.detail(p1, "3.0.0")).deploy_count, 3)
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
        assert.strictEqual(expectSome(yield* store.previousWithCommits(ORG_A, "v3")).version, "v1")

        const v2 = expectSome(yield* store.organizationRelease(ORG_A, "v2"), "v2 不存在")
        yield* inTx(
          store.update(ORG_A, "v2", {
            url: Option.none(),
            releasedAt: Option.some(1_700_400_150),
            status: Option.none(),
          }),
        )
        yield* inTx(store.setCommits(v2.id, [commit("two", 1_700_400_200)]))
        assert.strictEqual(expectSome(yield* store.previousWithCommits(ORG_A, "v3")).version, "v2")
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
        assert.isDefined(issueId, "Issue 写入失败")
        const [hash] = yield* db
          .insert(groupHashes)
          .values({ issueId, projectId: p1, strategy: "message", hash: "guard" })
          .returning({ id: groupHashes.id })
          .pipe(Effect.orDie)
        assert.isDefined(hash)
        yield* db
          .insert(groupReleases)
          .values({
            hashId: hash.id,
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
            .where(eq(groupReleases.hashId, hash.id))
            .pipe(Effect.orDie)).length,
          0,
        )
        assert.strictEqual((yield* db.select().from(commits).pipe(Effect.orDie)).length, 1)
      }),
    )
  })
})
