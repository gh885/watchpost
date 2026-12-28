import type { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

export type EndpointArgs<
  Group extends HttpApiGroup.Constraint,
  Name extends keyof Group["endpoints"],
> = Pick<
  HttpApiEndpoint.Request<Group["endpoints"][Name]>,
  Extract<keyof HttpApiEndpoint.Request<Group["endpoints"][Name]>, "params" | "query" | "payload">
>
