import type { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

export type EndpointArgs<
  Group extends HttpApiGroup.Constraint,
  Name extends keyof Group["endpoints"],
> = ([HttpApiEndpoint.Params<Group["endpoints"][Name]>] extends [never]
  ? unknown
  : { readonly params: HttpApiEndpoint.Params<Group["endpoints"][Name]>["Type"] }) &
  ([HttpApiEndpoint.Query<Group["endpoints"][Name]>] extends [never]
    ? unknown
    : { readonly query: HttpApiEndpoint.Query<Group["endpoints"][Name]>["Type"] }) &
  ([HttpApiEndpoint.Payload<Group["endpoints"][Name]>] extends [never]
    ? unknown
    : { readonly payload: HttpApiEndpoint.Payload<Group["endpoints"][Name]>["Type"] })
