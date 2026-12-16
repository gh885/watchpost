import { NodeFileSystem, NodeRuntime } from "@effect/platform-node"
import { launchWithConfig } from "@watchpost/config/runtime"
import { ConfigProvider, Effect } from "effect"

import { apiConfig } from "./config/env.ts"
import { appLayer } from "./layer.ts"

NodeRuntime.runMain(
  launchWithConfig(apiConfig, appLayer).pipe(
    Effect.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
  ),
)
