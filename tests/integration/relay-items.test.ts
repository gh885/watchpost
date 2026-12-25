import { assert } from "@effect/vitest"
import { InvalidPayload, type ProjectId } from "@watchpost/contract"
import { decodeJson, nowSeconds, waitUntil } from "@watchpost/testing/effect"
import { Effect, Option, Schema } from "effect"

import { buildEnvelope, makeEventId, messagePayload } from "../shared/envelope.ts"
import { sumUsageBuckets } from "../shared/usage.ts"
import { EndToEndEnv, type TenantClient, waitForInboxDrained, withEndToEnd } from "./harness.ts"
import { outcomeQuantity, readOutcomeRows } from "./outcomes.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const RelayAckSchema = Schema.Struct({ id: Schema.NullOr(Schema.String) })

const buildEnvelopeBytes = (
  header: Readonly<Record<string, unknown>>,
  items: readonly {
    readonly header: Readonly<Record<string, unknown>>
    readonly payload: Uint8Array
  }[],
): Uint8Array<ArrayBuffer> => {
  const chunks: Uint8Array[] = [encoder.encode(`${JSON.stringify(header)}\n`)]
  for (const item of items) {
    const headerLine = JSON.stringify({ ...item.header, length: item.payload.byteLength })
    chunks.push(encoder.encode(`${headerLine}\n`), item.payload, encoder.encode("\n"))
  }
  const output = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

const waitForAcceptedCount = (
  client: TenantClient,
  projectId: ProjectId,
  expected: number,
  label: string,
) =>
  waitUntil(
    label,
    client.api.usage.getUsage({ params: { projectId }, query: {} }).pipe(
      Effect.map((usage) => {
        const totals = sumUsageBuckets(usage.buckets)
        return totals.accepted === expected ? Option.some(undefined) : Option.none()
      }),
      Effect.orDie,
    ),
  )

withEndToEnd("跨应用闭环：Relay Envelope 非 event item 路由与落库", (test) => {
  test.effect("attachment 与 feedback item 经项队列由 worker 落库并可查询下载", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)
      const now = yield* nowSeconds
      const eventId = makeEventId(0x811)
      const attachmentBytes = encoder.encode("first line\nsecond line")

      const body = buildEnvelopeBytes({ event_id: eventId }, [
        {
          header: { type: "event" },
          payload: encoder.encode(
            JSON.stringify({
              event_id: eventId,
              ...messagePayload({ timestamp: now, formatted: "with attachment and feedback" }),
            }),
          ),
        },
        {
          header: {
            type: "attachment",
            filename: "crash.log",
            content_type: "text/plain",
            attachment_type: "event.attachment",
          },
          payload: attachmentBytes,
        },
        {
          header: { type: "user_report" },
          payload: encoder.encode(
            JSON.stringify({
              event_id: eventId,
              comments: "checkout broken",
              name: "Alice",
              email: "alice@example.com",
            }),
          ),
        },
      ])

      yield* client.sendEventOk(body)
      yield* client.waitForEvent(eventId)
      yield* waitForAcceptedCount(client, tenant.projectId, 3, "事件、附件与反馈均记录 accepted")
      yield* waitForInboxDrained("事件、附件与反馈消费完成")

      const attachments = yield* client.api.events.listEventAttachments({
        params: { projectId: tenant.projectId, eventId },
      })
      assert.strictEqual(attachments.attachments.length, 1)
      const attachment = attachments.attachments[0]
      assert.isDefined(attachment)
      assert.strictEqual(attachment.name, "crash.log")
      assert.strictEqual(attachment.content_type, "text/plain")
      assert.strictEqual(attachment.type, "event.attachment")
      assert.strictEqual(attachment.size, attachmentBytes.byteLength)

      const downloaded = yield* client.api.events.downloadEventAttachment({
        params: { projectId: tenant.projectId, eventId, attachmentId: attachment.id },
        query: {},
      })
      assert.strictEqual(decoder.decode(downloaded), "first line\nsecond line")

      const feedback = yield* client.api.feedback.listFeedback({
        params: { projectId: tenant.projectId },
        query: {},
      })
      assert.strictEqual(feedback.feedback.length, 1)
      const item = feedback.feedback[0]
      assert.isDefined(item)
      assert.strictEqual(item.source, "user_report")
      assert.strictEqual(item.event_id, eventId)
      assert.strictEqual(item.message, "checkout broken")
      assert.deepStrictEqual(item.name, Option.some("Alice"))
      assert.deepStrictEqual(item.email, Option.some("alice@example.com"))
      assert.strictEqual(item.attachments.length, 1)

      const rows = yield* readOutcomeRows(tenant.projectId)
      assert.strictEqual(outcomeQuantity(rows, { outcome: "accepted", category: "attachment" }), 1)
      assert.strictEqual(outcomeQuantity(rows, { outcome: "accepted", category: "feedback" }), 1)
    }),
  )

  test.effect("check_in item 经项队列异步更新已有监控签到并记录 monitor 用量", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)
      const monitor = yield* client.api.monitors.createCronMonitor({
        params: { projectId: tenant.projectId },
        payload: {
          name: "Nightly Backup",
          slug: "nightly-backup",
          config: {
            schedule: { type: "interval", value: 1, unit: "hour" },
            timezone: "UTC",
            checkin_margin: 1,
            max_runtime: 30,
            failure_issue_threshold: 1,
            recovery_threshold: 1,
          },
        },
      })
      const checkInId = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

      const response = yield* client.sendEventOk(
        buildEnvelope({}, [
          {
            header: { type: "check_in" },
            payload: {
              monitor_slug: monitor.slug,
              check_in_id: checkInId,
              status: "ok",
              environment: "prod",
            },
          },
        ]),
      )
      assert.strictEqual((yield* decodeJson(RelayAckSchema, response.text)).id, checkInId)
      yield* waitForAcceptedCount(
        client,
        tenant.projectId,
        1,
        "check_in item 记录 monitor accepted",
      )
      yield* waitForInboxDrained("check_in item 消费完成")

      const checkIns = yield* client.api.monitors.listCronCheckIns({
        params: { projectId: tenant.projectId, monitorId: monitor.id },
        query: {},
      })
      assert.strictEqual(checkIns.checkins.length, 1)
      assert.strictEqual(checkIns.checkins[0]?.guid, checkInId)
      assert.strictEqual(checkIns.checkins[0]?.status, "ok")

      const rows = yield* readOutcomeRows(tenant.projectId)
      assert.strictEqual(outcomeQuantity(rows, { outcome: "accepted", category: "monitor" }), 1)
    }),
  )

  test.effect("attachment 缺少有效事件 ID 返回 400 并记 invalid/missing_event_id", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = yield* env.forTenant(tenant)

      const response = yield* client.sendEnvelope(
        buildEnvelopeBytes({}, [
          {
            header: { type: "attachment", filename: "orphan.txt" },
            payload: encoder.encode("orphan"),
          },
        ]),
      )
      assert.strictEqual(response.status, 400)
      const problem = yield* decodeJson(InvalidPayload, response.text)
      assert.strictEqual(problem.reason, "InvalidEventId")

      const rows = yield* readOutcomeRows(tenant.projectId)
      assert.strictEqual(
        outcomeQuantity(rows, {
          outcome: "invalid",
          reason: "missing_event_id",
          category: "attachment",
        }),
        1,
      )
    }),
  )
})
