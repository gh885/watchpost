import { assert } from "@effect/vitest"
import { Db } from "@watchpost/postgres"
import { ConfigPatch, ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { projectStoreLayer } from "@watchpost/projects/db"
import { ProjectStore } from "@watchpost/projects/service"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { makeDecoder } from "@watchpost/testing/effect"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { sql } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"
import { TestClock } from "effect/testing"

import { cachedProjectAuthLayer } from "../src/auth-cache.ts"

const decodeProjectId = makeDecoder(ProjectIdSchema)
const project = (raw: string): ProjectId => decodeProjectId(raw)

const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000001"
const AUTH_CACHE_TTL_SECONDS = 5

const authCacheLayer = cachedProjectAuthLayer(AUTH_CACHE_TTL_SECONDS).pipe(
  Layer.provide(projectStoreLayer),
  Layer.provideMerge(webCryptoLayer),
)

withTestPostgresLayer(
  "Relay 鉴权缓存不变量",
  authCacheLayer,
  (test) => {
    test.effect("成功鉴权在 TTL 内命中缓存，过期后重读，失败不缓存且按项目隔离", () =>
      Effect.gen(function* () {
        const db = yield* Db
        const store = yield* ProjectStore
        const p1 = project("101")
        const p2 = project("102")

        yield* db
          .execute(
            sql`INSERT INTO projects (id, organization_id, slug)
                VALUES ('101', ${ORGANIZATION_ID}::uuid, 'web'), ('102', ${ORGANIZATION_ID}::uuid, 'mobile')`,
          )
          .pipe(Effect.orDie)
        yield* db
          .execute(sql`INSERT INTO project_keys (project_id, public_key) VALUES ('101', 'key-a')`)
          .pipe(Effect.orDie)

        const first = yield* store.authorize(p1, "key-a")
        assert.strictEqual(first.revision, 1)

        yield* store.updateConfig(p1, {
          projectRoot: ConfigPatch.keep(),
          eventQuotaPerHour: ConfigPatch.keep(),
          transactionQuotaPerHour: ConfigPatch.keep(),
          allowedDomains: Option.some(["allowed.example"]),
          filters: Option.none(),
        })

        const cached = yield* store.authorize(p1, "key-a")
        assert.strictEqual(cached.revision, 1, "TTL 内应命中缓存")
        assert.deepStrictEqual(cached.allowedDomains, [])

        yield* TestClock.adjust(`${AUTH_CACHE_TTL_SECONDS + 1} seconds`)
        const fresh = yield* store.authorize(p1, "key-a")
        assert.strictEqual(fresh.revision, 2, "TTL 过期后应重读最新配置")
        assert.deepStrictEqual(fresh.allowedDomains, ["allowed.example"])

        const wrongProject = yield* Effect.flip(store.authorize(p2, "key-a"))
        assert.strictEqual(wrongProject._tag, "DeniedError", "缓存键必须区分项目")

        const missing = yield* Effect.flip(store.authorize(p1, "key-b"))
        assert.strictEqual(missing._tag, "DeniedError")
        yield* db
          .execute(sql`INSERT INTO project_keys (project_id, public_key) VALUES ('101', 'key-b')`)
          .pipe(Effect.orDie)
        const recovered = yield* store.authorize(p1, "key-b")
        assert.strictEqual(recovered.revision, 2, "失败结果不缓存，新 key 立即可用")
      }),
    )
  },
  { clock: "test" },
)
