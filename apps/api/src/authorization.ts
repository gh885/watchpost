import {
  CurrentActor,
  CurrentProject,
  Forbidden,
  ProjectAuthorization,
  asProblems,
} from "@watchpost/api"
import { ProjectStore } from "@watchpost/projects"
import { Effect, Layer, Redacted } from "effect"
import { HttpRouter } from "effect/http"

export const authorization = Layer.effect(
  ProjectAuthorization,
  Effect.gen(function* () {
    const store = yield* ProjectStore
    return ProjectAuthorization.of({
      bearer: Effect.fn("api.authorizeProject")(function* (httpEffect, { credential }) {
        const access = yield* store.authorizeToken(Redacted.value(credential)).pipe(asProblems)
        const route = yield* HttpRouter.RouteContext
        if (route.params.projectId !== access.projectId)
          return yield* new Forbidden({ detail: "项目访问被拒绝" })
        return yield* httpEffect.pipe(
          Effect.provideService(CurrentProject, access.projectId),
          Effect.provideService(CurrentActor, access.tokenId),
        )
      }),
    })
  }),
)
