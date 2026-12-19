import { launch } from "@watchpost/runtime/runtime"

import { apiConfig } from "./config/env.ts"
import { appLayer } from "./layer.ts"

launch(apiConfig, appLayer)
