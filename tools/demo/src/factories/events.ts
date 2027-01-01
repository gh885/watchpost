import { faker } from "@faker-js/faker"
import {
  EventIdSchema,
  IssueIdSchema,
  ProjectIdSchema,
  type EventId,
  type IssueId,
  type IssueStatus,
  type ProjectId,
} from "@watchpost/contract"
import { EventSchema, type Level, type RawEvent } from "@watchpost/events"
import { EventManager } from "@watchpost/ingest"
import { IssueStore } from "@watchpost/issues/db"
import { Database } from "@watchpost/postgres"
import { DateTime, Effect, Option, Predicate, Record as EffectRecord, Schema } from "effect"

import {
  DEMO_MANAGER_EMAIL,
  DEMO_MEMBER_A_EMAIL,
  DEMO_MEMBER_B_EMAIL,
  DEMO_RELEASES,
  type DemoProject,
} from "../scenario.ts"
import type { DemoIdentity } from "./identity.ts"

export type DemoIssueSeed = {
  readonly issueId: IssueId
  readonly eventId: EventId
  readonly environment: string
  readonly release: string
  readonly timestamp: number
  readonly status: IssueStatus
  readonly title: string
  readonly level: Level
  readonly index: number
}

export type DemoProjectSeed = {
  readonly project: DemoProject
  readonly projectId: ProjectId
  readonly issues: readonly DemoIssueSeed[]
  readonly events: number
}

type ErrorTemplate = readonly [
  type: string,
  value: string,
  filename: string,
  fn: string,
  level?: Extract<Level, "error" | "warning" | "fatal">,
]

const KIND = {
  web: {
    prefix: "src/",
    runner: "lib/run.ts",
    transaction: "/checkout",
    routes: ["GET /products", "POST /checkout"],
  },
  api: {
    prefix: "app/",
    runner: "lib/run.py",
    transaction: "/v1/orders",
    routes: ["GET /api/orders", "POST /api/payments/charge"],
  },
  worker: {
    prefix: "internal/",
    runner: "lib/run.go",
    transaction: "/internal/ledger",
    routes: ["job.processInvoice", "job.exportReports"],
  },
} as const

const TEMPLATES: Record<DemoProject["kind"], readonly ErrorTemplate[]> = {
  web: [
    [
      "TypeError",
      "Cannot read properties of undefined (reading 'cart')",
      "cart/CartSummary.tsx",
      "CartSummary",
    ],
    [
      "ChunkLoadError",
      "Loading checkout page chunk failed",
      "router/loadCheckout.ts",
      "loadCheckout",
    ],
    ["NetworkError", "Product search request timed out", "api/products.ts", "fetchProducts"],
    [
      "ValidationError",
      "Checkout address is missing postal code",
      "checkout/address.ts",
      "validateAddress",
      "warning",
    ],
    [
      "RateLimitWarning",
      "Payment provider rate limit is approaching",
      "payments/provider.ts",
      "charge",
      "warning",
    ],
    [
      "DatabaseError",
      "Connection pool exhausted while fetching orders",
      "orders/repository.ts",
      "listOrders",
    ],
    ["ReferenceError", "analytics is not defined", "analytics/track.ts", "trackEvent"],
    ["RangeError", "Maximum call stack size exceeded", "search/parser.ts", "parseQuery"],
  ],
  api: [
    [
      "ConnectionError",
      "Redis connection timed out after 30s",
      "cache/redis_client.py",
      "get_session",
    ],
    [
      "IntegrityError",
      "duplicate key value violates unique constraint",
      "orders/repository.py",
      "insert_order",
    ],
    ["Timeout", "Payment provider request timed out", "payments/gateway.py", "charge_card"],
    [
      "ValidationError",
      "postal_code is required",
      "checkout/schema.py",
      "validate_payload",
      "warning",
    ],
    [
      "RateLimitError",
      "Upstream rate limit reached for tenant acme",
      "ratelimit/middleware.py",
      "check_limit",
      "warning",
    ],
    ["KeyError", "'user_id'", "users/service.py", "load_profile"],
    ["OperationalError", "Too many clients already", "db/engine.py", "connect"],
    ["TemplateNotFound", "receipt.html", "mailer/renderer.py", "render_receipt"],
  ],
  worker: [
    [
      "PanicError",
      "runtime error: index out of range [3] with length 3",
      "jobs/import.go",
      "runImport",
    ],
    [
      "TimeoutError",
      "context deadline exceeded while locking invoice",
      "billing/lock.go",
      "LockInvoice",
    ],
    ["DeadlockError", "deadlock detected while updating ledger", "ledger/post.go", "Post"],
    [
      "ThrottlingError",
      "request throttled by downstream",
      "queue/publisher.go",
      "Publish",
      "warning",
    ],
    [
      "SerializationError",
      "cannot unmarshal report payload",
      "reports/decode.go",
      "Decode",
      "warning",
    ],
    [
      "NilPointerError",
      "invalid memory address or nil pointer dereference",
      "jobs/sweep.go",
      "Sweep",
    ],
    ["IOError", "write /data/report.csv: no space left on device", "reports/export.go", "Export"],
    ["ConfigError", "missing required env REPORT_BUCKET", "config/load.go", "Load"],
  ],
}

const BREADCRUMBS: Record<DemoProject["kind"], readonly (readonly [string, string])[]> = {
  web: [
    ["navigation", "/products"],
    ["ui.click", "button.add-to-cart"],
    ["http", "POST /api/cart 200"],
    ["ui.click", "button.checkout"],
    ["http", "POST /api/checkout 500"],
  ],
  api: [
    ["http", "GET /api/orders 200"],
    ["query", "SELECT orders WHERE id = $1"],
    ["http", "POST /api/payments/charge 500"],
  ],
  worker: [
    ["queue", "job.processInvoice claimed"],
    ["console", "loaded invoice batch"],
    ["http", "POST /internal/ledger 500"],
  ],
}

const ISSUE_PRIORITIES = ["high", "medium", "low"] as const
const decodeEvent = Schema.decodeUnknownEffect(EventSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownEffect(IssueIdSchema)
const decodeEventId = Schema.decodeUnknownEffect(EventIdSchema)

const hex = (length: number, prefix?: string) =>
  faker.string.hexadecimal(
    prefix === undefined ? { length, casing: "lower" } : { length, casing: "lower", prefix },
  )

const variantFilename = (filename: string, variant: number) => {
  if (variant === 0) return filename
  const slash = filename.lastIndexOf("/")
  return slash >= 0
    ? `${filename.slice(0, slash + 1)}v${variant + 1}/${filename.slice(slash + 1)}`
    : `v${variant + 1}/${filename}`
}

const baseEvent = <T extends "error" | "transaction">(
  type: T,
  project: DemoProject,
  timestamp: number,
) => ({
  type,
  event_id: hex(32, ""),
  timestamp,
  platform: project.platform,
  environment: faker.helpers.weightedArrayElement([
    { weight: 7, value: "production" },
    { weight: 3, value: "staging" },
  ]),
  release: faker.helpers.weightedArrayElement([
    { weight: 8, value: DEMO_RELEASES[0] },
    { weight: 2, value: DEMO_RELEASES[1] },
  ]),
})

const traceContext = () => ({ trace: { trace_id: hex(32, ""), span_id: hex(16, "") } })

const makeErrorEvent = (
  project: DemoProject,
  [type, value, filename, fn, level]: ErrorTemplate,
  timestamp: number,
  userIndex: number,
  variant: number,
): typeof EventSchema.Encoded => {
  const n = userIndex + 1
  const { prefix, runner } = KIND[project.kind]
  return {
    ...baseEvent("error", project, timestamp),
    level: level ?? "error",
    exception: {
      values: [
        {
          type,
          value,
          mechanism: { type: "generic", handled: false },
          stacktrace: {
            frames: [
              {
                filename: `${prefix}${runner}`,
                function: "run",
                lineno: faker.number.int({ min: 10, max: 200 }),
                in_app: false,
              },
              {
                filename: variantFilename(`${prefix}${filename}`, variant),
                function: fn,
                lineno: faker.number.int({ min: 5, max: 480 }),
                colno: faker.number.int({ min: 1, max: 40 }),
                in_app: true,
              },
            ],
          },
        },
      ],
    },
    contexts: traceContext(),
    user: { id: `user-${n}`, username: `user${n}`, email: `user${n}@example.com` },
  }
}

const withPayloadExtras = (raw: RawEvent, kind: DemoProject["kind"]): RawEvent => {
  const timestamp = typeof raw.timestamp === "number" ? raw.timestamp : 0
  const crumbs = BREADCRUMBS[kind]
  const contexts = Predicate.isObject(raw.contexts) ? raw.contexts : {}
  const tags = EffectRecord.filter(
    {
      environment: raw.environment,
      release: raw.release,
      platform: raw.platform,
      server_name: `worker-${faker.number.int({ min: 1, max: 9 })}`,
      runtime: "node v22.11.0",
      browser: "Chrome 141",
    },
    Predicate.isNotUndefined,
  )
  return {
    ...raw,
    breadcrumbs: crumbs.map(([category, message], index) => ({
      timestamp: timestamp - (crumbs.length - index) * 12,
      type: "default",
      category,
      level: "info",
      message,
    })),
    extra: {
      requestId: faker.string.uuid(),
      queue: kind === "worker" ? "invoice-batch" : "web",
      retries: faker.number.int({ min: 0, max: 5 }),
    },
    tags,
    transaction: KIND[kind].transaction,
    request: { url: `https://shop.example.com/${kind}` },
    sdk: { name: "sentry.javascript.node", version: "9.4.0" },
    contexts: {
      ...contexts,
      browser: { name: "Chrome", version: "141.0.7390" },
      os: { name: "Windows", version: "11" },
      device: { family: "MacBook Pro", model: "MacBookPro18,3", brand: "Apple" },
      runtime: { name: "node", version: "22.11.0" },
    },
  }
}

const statusForIndex = (index: number): IssueStatus => {
  const position = index % 8
  if (position < 5) return "unresolved"
  return position < 7 ? "resolved" : "ignored"
}

export const seedProjectEvents = Effect.fn("demo.seedProjectEvents")(function* (
  project: DemoProject,
  identity: DemoIdentity,
  issueCount: number,
) {
  const events = yield* EventManager
  const issueStore = yield* IssueStore
  const database = yield* Database
  const projectId = yield* decodeProjectId(project.id).pipe(Effect.orDie)
  const now = yield* Effect.map(DateTime.now, DateTime.toEpochSeconds)
  const templates = faker.helpers.shuffle([...TEMPLATES[project.kind]])

  const saveEvent = Effect.fn("demo.projectEvent")(function* (
    encoded: typeof EventSchema.Encoded,
    timestamp: number,
  ) {
    const event = yield* decodeEvent(encoded).pipe(Effect.orDie)
    return yield* events.save(
      { project_id: projectId, event, raw: withPayloadExtras(encoded, project.kind) },
      {
        receivedAt: timestamp,
        configRevision: 1,
        complete: Option.none(),
        projectRoot: Option.none(),
      },
    )
  })

  let eventTotal = 0
  const plans: DemoIssueSeed[] = []
  const seenIssues = new Set<string>()

  for (let index = 0; index < issueCount; index += 1) {
    const template = templates[index % templates.length]
    if (template === undefined) continue
    const variant = Math.floor(index / templates.length)
    const firstSeen =
      now - Math.floor((issueCount - index) * 12 * 3600 + faker.number.int({ min: 0, max: 3600 }))
    const count = faker.number.int({ min: 4, max: 11 })
    const timestamps = Array.from({ length: count }, () =>
      faker.number.int({ min: firstSeen, max: now }),
    ).toSorted((a, b) => a - b)
    let issueId: Option.Option<string> = Option.none()
    let latestEventId: string | undefined
    let latestTimestamp = firstSeen
    let latestEnvironment = "production"
    let latestRelease: string = DEMO_RELEASES[0]
    for (const timestamp of timestamps) {
      const encoded = makeErrorEvent(
        project,
        template,
        timestamp,
        faker.number.int({ min: 0, max: 6 }),
        variant,
      )
      const result = yield* saveEvent(encoded, timestamp)
      eventTotal += 1
      if (result.kind === "stored") {
        if (Option.isNone(issueId)) issueId = Option.some(result.issueId)
        latestEventId = result.eventId
        latestTimestamp = timestamp
        latestEnvironment = encoded.environment ?? "production"
        latestRelease = encoded.release ?? DEMO_RELEASES[0]
      }
    }
    if (Option.isSome(issueId) && latestEventId !== undefined && !seenIssues.has(issueId.value)) {
      seenIssues.add(issueId.value)
      plans.push({
        issueId: yield* decodeIssueId(issueId.value).pipe(Effect.orDie),
        eventId: yield* decodeEventId(latestEventId).pipe(Effect.orDie),
        environment: latestEnvironment,
        release: latestRelease,
        timestamp: latestTimestamp,
        status: statusForIndex(index),
        title: `${template[0]}: ${template[1]}`,
        level: template[4] ?? "error",
        index,
      })
    }
  }

  for (const route of KIND[project.kind].routes) {
    const timestamp = now - faker.number.int({ min: 60, max: 7200 })
    const trace = traceContext()
    const start = timestamp - faker.number.float({ min: 0.1, max: 1.2 })
    const encoded: typeof EventSchema.Encoded = {
      ...baseEvent("transaction", project, timestamp),
      transaction: route,
      start_timestamp: start,
      contexts: { trace: { ...trace.trace, op: "http.server", status: "ok" } },
      spans: [
        {
          span_id: hex(16, ""),
          parent_span_id: trace.trace.span_id,
          op: "db.query",
          description: route,
          start_timestamp: start + 0.05,
          timestamp,
          status: "ok",
          tags: { route },
        },
      ],
    }
    yield* saveEvent(encoded, timestamp)
    eventTotal += 1
  }

  const assignees = [
    identity.ownerId,
    identity.userIds.get(DEMO_MANAGER_EMAIL),
    identity.userIds.get(DEMO_MEMBER_A_EMAIL),
    identity.userIds.get(DEMO_MEMBER_B_EMAIL),
  ]
  for (const plan of plans) {
    const priority = ISSUE_PRIORITIES[plan.index % ISSUE_PRIORITIES.length] ?? "medium"
    const assigneeId =
      plan.index % 3 === 1
        ? Option.none()
        : Option.fromUndefinedOr(assignees[plan.index % assignees.length])
    yield* database.transaction(
      Effect.gen(function* () {
        yield* issueStore.setPriority(projectId, plan.issueId, priority, identity.ownerId)
        yield* issueStore.setAssignee(projectId, plan.issueId, assigneeId, identity.ownerId)
        yield* issueStore.setStatus(
          projectId,
          plan.issueId,
          plan.status,
          identity.ownerId,
          Option.none(),
          Option.none(),
        )
      }),
    )
  }
  return { project, projectId, issues: plans, events: eventTotal } satisfies DemoProjectSeed
})
