import { assert } from "@effect/vitest"
import { UnavailableError } from "@watchpost/failure"
import { Database } from "@watchpost/postgres"
import { GET, expectStatus, fetchHttp } from "@watchpost/testing/http"
import { withTestPostgresLayer } from "@watchpost/testing/postgres"
import { Context, Effect } from "effect"

import {
  apiTestLayer,
  serveApi,
  type ApiStoresContext,
  type ApiStoresServices,
} from "./api-server.ts"

withTestPostgresLayer(
  "API 探活",
  apiTestLayer,
  (suite) => {
    suite.effect("健康探活 /health 与 /ready 反映数据库连通性，并透传 x-request-id", () =>
      Effect.gen(function* () {
        const health = yield* expectStatus(
          200,
          GET("/health", { headers: { "x-request-id": "req-probe-123" } }),
        )
        assert.strictEqual(health.headers.get("x-request-id"), "req-probe-123")

        const ready = yield* expectStatus(
          200,
          GET("/ready", { headers: { "x-request-id": "bad/header" } }),
        )
        const generatedId = ready.headers.get("x-request-id")
        assert.isNotNull(generatedId)
        assert.notStrictEqual(generatedId, "bad/header")
        assert.match(generatedId, /^[A-Za-z0-9._-]{1,128}$/)

        yield* Effect.scoped(
          Effect.gen(function* () {
            const baseContext = yield* Effect.context<ApiStoresServices>()
            const database = yield* Database
            const brokenContext: ApiStoresContext = Context.add(
              baseContext,
              Database,
              Database.of({
                ...database,
                ping: Effect.fail(new UnavailableError({ reason: "SqlError" })),
              }),
            )
            const brokenUrl = yield* serveApi(brokenContext)
            const liveness = yield* Effect.promise(() => fetchHttp(`${brokenUrl}/health`))
            assert.strictEqual(liveness.status, 200, "数据库不可用时 /health 仍应保持 200")
            const readiness = yield* Effect.promise(() => fetchHttp(`${brokenUrl}/ready`))
            assert.strictEqual(readiness.status, 503, "数据库不可用时 /ready 必须返回 503")
          }),
        )
      }),
    )
  },
  { truncateEach: false },
)
