import { Layer } from "effect"

import { commitOps } from "./postgres/commits.ts"
import { deployOps } from "./postgres/deploys.ts"
import { orgReleaseOps } from "./postgres/org-releases.ts"
import { projectReleaseOps } from "./postgres/project-releases.ts"
import { ReleaseStore } from "./service.ts"

export const releaseStoreLayer = Layer.succeed(
  ReleaseStore,
  ReleaseStore.of({
    ...projectReleaseOps,
    ...orgReleaseOps,
    ...commitOps,
    ...deployOps,
  }),
)
