import { Layer } from "effect"

import { ReleaseStore } from "../service.ts"
import { commitOps } from "./commits.ts"
import { deployOps } from "./deploys.ts"
import { orgReleaseOps } from "./org-releases.ts"
import { projectReleaseOps } from "./project-releases.ts"

export const releaseStoreLayer = Layer.succeed(
  ReleaseStore,
  ReleaseStore.of({
    ...projectReleaseOps,
    ...orgReleaseOps,
    ...commitOps,
    ...deployOps,
  }),
)
