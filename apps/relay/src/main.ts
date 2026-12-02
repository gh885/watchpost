import { createServer } from "node:http";
import { ConfigProvider, Effect, Layer, References } from "effect";
import { HttpRouter } from "effect/http";
import { SecureRandom } from "effect/crypto";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { EventStream } from "@watchpost/eventstream";
import { describe } from "@watchpost/eventtypes";
import type { Event } from "@watchpost/interfaces";
import { relayConfig } from "./config.ts";
import { buildMiddleware } from "./http/middleware.ts";
import { apiRoutes } from "./api.ts";

const logEvent = (event: Event) =>
  Effect.logInfo("收到事件", {
    eventId: event.event_id,
    title: describe(event).title,
    level: event.level ?? null,
    environment: event.environment ?? null,
  });

const program = Effect.gen(function* () {
  const config = yield* relayConfig;

  const appLayer = HttpRouter.serve(apiRoutes, {
    middleware: buildMiddleware(config.maxBodyBytes),
  }).pipe(
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provide(EventStream.inMemory({ capacity: config.eventQueueCapacity, consume: logEvent })),
    Layer.provide(NodeHttpServer.layer(() => createServer(), { port: config.port })),
  );

  return yield* Layer.launch(appLayer).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  );
});

NodeRuntime.runMain(program.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv()))));
