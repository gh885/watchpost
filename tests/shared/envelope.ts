import { fetchHttp, type HttpResult } from "@watchpost/testing/http"

export {
  buildClientReportEnvelope,
  buildEnvelope,
  buildEventEnvelope,
  buildTransactionEnvelope,
  encodeEnvelopeBytes,
  errorPayload,
  makeEventId,
  messagePayload,
} from "@watchpost/testing/envelope"

export const sendEnvelope = (
  relayUrl: string,
  projectId: string,
  publicKey: string,
  body: BodyInit,
  extraHeaders?: Readonly<Record<string, string>>,
): Promise<HttpResult> =>
  fetchHttp(`${relayUrl}/api/${projectId}/envelope/`, {
    method: "POST",
    headers: {
      "content-type": "application/x-sentry-envelope",
      "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${publicKey}`,
      ...extraHeaders,
    },
    body,
  })
