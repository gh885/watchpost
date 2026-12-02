import { Effect, Option, Schema } from "effect";
import type { HttpServerRequest } from "effect/http";

const supportedProtocolVersion = "7";
const authHeaderPrefix = /^Sentry\s+/i;

const sentryAuthSchema = Schema.Struct({
  sentry_key: Schema.String,
  sentry_version: Schema.optional(Schema.String),
  sentry_client: Schema.optional(Schema.String),
  sentry_secret: Schema.optional(Schema.String),
});

export class MissingAuth extends Schema.TaggedError<
  MissingAuth,
  { readonly brand: unique symbol }
>()(
  "MissingAuth",
  {
    detail: Schema.String,
  },
  { httpApiStatus: 403 },
) {}

export class UnsupportedProtocolVersion extends Schema.TaggedError<
  UnsupportedProtocolVersion,
  { readonly brand: unique symbol }
>()(
  "UnsupportedProtocolVersion",
  {
    detail: Schema.String,
  },
  { httpApiStatus: 400 },
) {}

const parseAuthHeader = (header: string) =>
  new URLSearchParams(header.replace(authHeaderPrefix, "").replace(/,\s*/g, "&"));

const mergeAuthParams = (url: string, header: string | undefined) => {
  const params = new URL(url, "http://localhost").searchParams;

  if (header !== undefined) {
    for (const [name, value] of parseAuthHeader(header)) {
      params.set(name, value);
    }
  }

  return params;
};

export const readSentryAuth = Effect.fn("relay.readSentryAuth")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const params = mergeAuthParams(request.url, request.headers["x-sentry-auth"]);
  const auth = Schema.decodeUnknownOption(sentryAuthSchema)(Object.fromEntries(params));

  if (Option.isNone(auth)) {
    return yield* new MissingAuth({ detail: "缺少鉴权信息" });
  }

  const version = auth.value.sentry_version;
  if (version !== undefined && version !== supportedProtocolVersion) {
    return yield* new UnsupportedProtocolVersion({ detail: `不支持的协议版本 ${version}` });
  }

  return auth.value;
});
