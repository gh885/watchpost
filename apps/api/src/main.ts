import { createServer } from "node:http";
import { ConfigProvider, Effect, Layer, References } from "effect";
import { HttpMiddleware, HttpRouter } from "effect/http";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { postgres } from "@watchpost/eventstore";
import { apiConfig } from "./config.ts";
import { apiRoutes } from "./api.ts";

const program = Effect.gen(function* () {
  const config = yield* apiConfig;

  const appLayer = HttpRouter.serve(apiRoutes, {
    middleware: (app) => app.pipe(HttpMiddleware.cors()),
  }).pipe(
    Layer.provide(postgres({ url: config.databaseUrl })),
    Layer.provide(NodeHttpServer.layer(() => createServer(), { port: config.port })),
  );

  return yield* Layer.launch(appLayer).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  );
});

NodeRuntime.runMain(program.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv()))));
