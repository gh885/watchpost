import { createServer } from "node:http";
import { ConfigProvider, DateTime, Effect, Layer, Option, References } from "effect";
import { HttpRouter } from "effect/http";
import { SecureRandom } from "effect/crypto";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { EventStore, isDuplicate, postgres as eventStorePostgres } from "@watchpost/eventstore";
import { EventStream } from "@watchpost/eventstream";
import { describe } from "@watchpost/eventtypes";
import { fingerprint } from "@watchpost/grouping";
import { normalize } from "@watchpost/ingest";
import { IssueStore, postgres as issueStorePostgres } from "@watchpost/issues";
import { Database, Db, live as postgres } from "@watchpost/postgres";
import { relayConfig } from "./config.ts";
import { buildMiddleware } from "./http/middleware.ts";
import { apiRoutes } from "./api.ts";

const program = Effect.gen(function* () {
  const config = yield* relayConfig;

  const streamLayer = Layer.unwrap(
    Effect.gen(function* () {
      const events = yield* EventStore;
      const issues = yield* IssueStore;
      const database = yield* Database;
      const db = yield* Db;
      const projectRoot = Option.getOrUndefined(config.projectRoot);

      return EventStream.inMemory({
        capacity: config.eventQueueCapacity,
        consume: (event) =>
          Effect.gen(function* () {
            const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000;
            const normalized = normalize(event, { now, projectRoot });
            const descriptor = describe(normalized.event);

            const stored = yield* database
              .transaction(
                Effect.gen(function* () {
                  const issueId = yield* issues.record({
                    projectId: normalized.project_id,
                    type: normalized.event.type,
                    fingerprint: fingerprint(normalized.event),
                    title: descriptor.title,
                    location: descriptor.location,
                    level: normalized.event.level,
                    timestamp: normalized.event.timestamp,
                  });

                  yield* events.insert(normalized, issueId);
                  return Option.some(issueId);
                }),
              )
              .pipe(Effect.catchIf(isDuplicate, () => Effect.succeed(Option.none<string>())));

            yield* Option.match(stored, {
              onNone: () =>
                Effect.logDebug("事件已存在，跳过", { eventId: normalized.event.event_id }),
              onSome: (issueId) =>
                Effect.logInfo("已保存事件", {
                  projectId: normalized.project_id,
                  eventId: normalized.event.event_id,
                  issueId,
                  title: descriptor.title,
                }),
            });
          }).pipe(Effect.provideService(Db, db)),
      });
    }),
  );

  const appLayer = HttpRouter.serve(apiRoutes, {
    middleware: buildMiddleware(config.maxBodyBytes),
  }).pipe(
    Layer.provide(streamLayer),
    Layer.provide(eventStorePostgres),
    Layer.provide(issueStorePostgres),
    Layer.provide(postgres({ url: config.databaseUrl })),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provide(NodeHttpServer.layer(() => createServer(), { port: config.port })),
  );

  return yield* Layer.launch(appLayer).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  );
});

NodeRuntime.runMain(program.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv()))));
