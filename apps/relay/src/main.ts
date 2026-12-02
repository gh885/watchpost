import { createServer } from "node:http";
import { ConfigProvider, Effect, Layer, References } from "effect";
import { HttpRouter } from "effect/http";
import { SecureRandom } from "effect/crypto";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { EventStore, postgres } from "@watchpost/eventstore";
import { EventStream } from "@watchpost/eventstream";
import { describe } from "@watchpost/eventtypes";
import { relayConfig } from "./config.ts";
import { buildMiddleware } from "./http/middleware.ts";
import { apiRoutes } from "./api.ts";

const program = Effect.gen(function* () {
  const config = yield* relayConfig;

  const streamLayer = Layer.unwrap(
    Effect.gen(function* () {
      const store = yield* EventStore;

      return EventStream.inMemory({
        capacity: config.eventQueueCapacity,
        consume: (event) =>
          store.insert(event).pipe(
            Effect.tap(() =>
              Effect.logInfo("已保存事件", {
                projectId: event.project_id,
                eventId: event.event.event_id,
                title: describe(event.event).title,
              }),
            ),
          ),
      });
    }),
  );

  const appLayer = HttpRouter.serve(apiRoutes, {
    middleware: buildMiddleware(config.maxBodyBytes),
  }).pipe(
    Layer.provide(streamLayer),
    Layer.provide(postgres({ url: config.databaseUrl })),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provide(NodeHttpServer.layer(() => createServer(), { port: config.port })),
  );

  return yield* Layer.launch(appLayer).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  );
});

NodeRuntime.runMain(program.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv()))));
