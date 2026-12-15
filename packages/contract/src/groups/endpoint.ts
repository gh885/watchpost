import type { HttpApiEndpoint } from "effect/http-api"

export type ParamsOf<Endpoint> = HttpApiEndpoint.Params<Endpoint>["Type"]
export type QueryOf<Endpoint> = HttpApiEndpoint.Query<Endpoint>["Type"]
export type PayloadOf<Endpoint> = HttpApiEndpoint.Payload<Endpoint>["Type"]
