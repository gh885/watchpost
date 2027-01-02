import { assert } from "@effect/vitest"
import { Db } from "@watchpost/postgres"
import { ConfigPatch } from "@watchpost/projects"
import { ProjectStore, projectKeys, projects } from "@watchpost/projects/db"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { organizationId, projectId as project } from "@watchpost/testing/ids"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { Effect, Layer, Option } from "effect"
import { TestClock } from "effect/testing"

import { cachedProjectAuthLayer } from "../src/auth-cache.ts"

const ORGANIZATION_ID = organizationId("00000000-0000-4000-8000-000000000001")
const AUTH_CACHE_TTL_SECONDS = 5

const authCacheLayer = cachedProjectAuthLayer(AUTH_CACHE_TTL_SECONDS).pipe(
  Layer.provide(ProjectStore.layer),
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

        const insertKey = (projectId: typeof p1, publicKey: string) =>
          db.insert(projectKeys).values({ projectId, publicKey }).pipe(Effect.orDie)

        yield* db
          .insert(projects)
          .values([
            { id: p1, organizationId: ORGANIZATION_ID, slug: "web" },
            { id: p2, organizationId: ORGANIZATION_ID, slug: "mobile" },
          ])
          .pipe(Effect.orDie)
        yield* insertKey(p1, "key-a")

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
        yield* insertKey(p1, "key-b")
        const recovered = yield* store.authorize(p1, "key-b")
        assert.strictEqual(recovered.revision, 2, "失败结果不缓存，新 key 立即可用")
      }),
    )
  },
  { clock: "test" },
)
