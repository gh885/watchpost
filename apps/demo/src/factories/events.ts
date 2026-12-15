import { faker } from "@faker-js/faker"
import { IssueIdSchema, ProjectIdSchema } from "@watchpost/contract"
import {
  EventSchema,
  type Event,
  type Level,
  type ProjectEvent,
  type RawEvent,
} from "@watchpost/events/interfaces"
import { IssueStore } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { DateTime, Effect, Option, Schema } from "effect"
import { EventManager } from "worker/event-manager"

import type { DemoProject } from "../scenario.ts"
import type { DemoIdentity } from "./identity.ts"

type ErrorTemplate = {
  readonly type: string
  readonly value: string
  readonly filename: string
  readonly fn: string
  readonly level?: Extract<Level, "error" | "warning" | "fatal">
}

const WEB_TEMPLATES: readonly ErrorTemplate[] = [
  {
    type: "TypeError",
    value: "Cannot read properties of undefined (reading 'cart')",
    filename: "src/cart/CartSummary.tsx",
    fn: "CartSummary",
  },
  {
    type: "ChunkLoadError",
    value: "Loading checkout page chunk failed",
    filename: "src/router/loadCheckout.ts",
    fn: "loadCheckout",
  },
  {
    type: "NetworkError",
    value: "Product search request timed out",
    filename: "src/api/products.ts",
    fn: "fetchProducts",
  },
  {
    type: "ValidationError",
    value: "Checkout address is missing postal code",
    filename: "src/checkout/address.ts",
    fn: "validateAddress",
    level: "warning",
  },
  {
    type: "RateLimitWarning",
    value: "Payment provider rate limit is approaching",
    filename: "src/payments/provider.ts",
    fn: "charge",
    level: "warning",
  },
  {
    type: "DatabaseError",
    value: "Connection pool exhausted while fetching orders",
    filename: "src/orders/repository.ts",
    fn: "listOrders",
  },
  {
    type: "ReferenceError",
    value: "analytics is not defined",
    filename: "src/analytics/track.ts",
    fn: "trackEvent",
  },
  {
    type: "RangeError",
    value: "Maximum call stack size exceeded",
    filename: "src/search/parser.ts",
    fn: "parseQuery",
  },
]

const API_TEMPLATES: readonly ErrorTemplate[] = [
  {
    type: "ConnectionError",
    value: "Redis connection timed out after 30s",
    filename: "app/cache/redis_client.py",
    fn: "get_session",
  },
  {
    type: "IntegrityError",
    value: "duplicate key value violates unique constraint",
    filename: "app/orders/repository.py",
    fn: "insert_order",
  },
  {
    type: "Timeout",
    value: "Payment provider request timed out",
    filename: "app/payments/gateway.py",
    fn: "charge_card",
  },
  {
    type: "ValidationError",
    value: "postal_code is required",
    filename: "app/checkout/schema.py",
    fn: "validate_payload",
    level: "warning",
  },
  {
    type: "RateLimitError",
    value: "Upstream rate limit reached for tenant acme",
    filename: "app/ratelimit/middleware.py",
    fn: "check_limit",
    level: "warning",
  },
  { type: "KeyError", value: "'user_id'", filename: "app/users/service.py", fn: "load_profile" },
  {
    type: "OperationalError",
    value: "Too many clients already",
    filename: "app/db/engine.py",
    fn: "connect",
  },
  {
    type: "TemplateNotFound",
    value: "receipt.html",
    filename: "app/mailer/renderer.py",
    fn: "render_receipt",
  },
]

const WORKER_TEMPLATES: readonly ErrorTemplate[] = [
  {
    type: "PanicError",
    value: "runtime error: index out of range [3] with length 3",
    filename: "internal/jobs/import.go",
    fn: "runImport",
  },
  {
    type: "TimeoutError",
    value: "context deadline exceeded while locking invoice",
    filename: "internal/billing/lock.go",
    fn: "LockInvoice",
  },
  {
    type: "DeadlockError",
    value: "deadlock detected while updating ledger",
    filename: "internal/ledger/post.go",
    fn: "Post",
  },
  {
    type: "ThrottlingError",
    value: "request throttled by downstream",
    filename: "internal/queue/publisher.go",
    fn: "Publish",
    level: "warning",
  },
  {
    type: "SerializationError",
    value: "cannot unmarshal report payload",
    filename: "internal/reports/decode.go",
    fn: "Decode",
    level: "warning",
  },
  {
    type: "NilPointerError",
    value: "invalid memory address or nil pointer dereference",
    filename: "internal/jobs/sweep.go",
    fn: "Sweep",
  },
  {
    type: "IOError",
    value: "write /data/report.csv: no space left on device",
    filename: "internal/reports/export.go",
    fn: "Export",
  },
  {
    type: "ConfigError",
    value: "missing required env REPORT_BUCKET",
    filename: "internal/config/load.go",
    fn: "Load",
  },
]

const TEMPLATES: Record<DemoProject["kind"], readonly ErrorTemplate[]> = {
  web: WEB_TEMPLATES,
  api: API_TEMPLATES,
  worker: WORKER_TEMPLATES,
}

const TRANSACTION_ROUTES: Record<DemoProject["kind"], readonly string[]> = {
  web: ["GET /products", "POST /checkout"],
  api: ["GET /api/orders", "POST /api/payments/charge"],
  worker: ["job.processInvoice", "job.exportReports"],
}

const RUNNER_FILES: Record<DemoProject["kind"], string> = {
  web: "src/lib/run.ts",
  api: "app/lib/run.py",
  worker: "internal/lib/run.go",
}

const variantFilename = (filename: string, variant: number) => {
  if (variant === 0) return filename
  const slash = filename.lastIndexOf("/")
  return slash >= 0
    ? `${filename.slice(0, slash + 1)}v${variant + 1}/${filename.slice(slash + 1)}`
    : `v${variant + 1}/${filename}`
}

const decodeEvent = Schema.decodeUnknownEffect(EventSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownEffect(IssueIdSchema)

const RELEASES = ["v2.4.1", "v2.4.0"] as const

function pickEnvironment() {
  return faker.number.float() < 0.7 ? "production" : "staging"
}

function pickRelease() {
  return faker.number.float() < 0.8 ? RELEASES[0] : RELEASES[1]
}

function makeErrorEvent(
  project: DemoProject,
  template: ErrorTemplate,
  timestamp: number,
  userIndex: number,
  variant: number,
): typeof EventSchema.Encoded {
  return {
    type: "error",
    event_id: faker.string.hexadecimal({ length: 32, casing: "lower", prefix: "" }),
    timestamp,
    level: template.level ?? "error",
    platform: project.platform,
    environment: pickEnvironment(),
    release: pickRelease(),
    exception: {
      values: [
        {
          type: template.type,
          value: template.value,
          mechanism: { type: "generic", handled: false },
          stacktrace: {
            frames: [
              {
                filename: RUNNER_FILES[project.kind],
                function: "run",
                lineno: faker.number.int({ min: 10, max: 200 }),
                in_app: false,
              },
              {
                filename: variantFilename(template.filename, variant),
                function: template.fn,
                lineno: faker.number.int({ min: 5, max: 480 }),
                colno: faker.number.int({ min: 1, max: 40 }),
                in_app: true,
              },
            ],
          },
        },
      ],
    },
    contexts: {
      trace: {
        trace_id: faker.string.hexadecimal({ length: 32, casing: "lower", prefix: "" }),
        span_id: faker.string.hexadecimal({ length: 16, casing: "lower" }),
      },
    },
    user: {
      id: `user-${userIndex + 1}`,
      username: `user${userIndex + 1}`,
      email: `user${userIndex + 1}@example.com`,
    },
  }
}

function makeTransactionEvent(
  project: DemoProject,
  route: string,
  timestamp: number,
): typeof EventSchema.Encoded {
  return {
    type: "transaction",
    event_id: faker.string.hexadecimal({ length: 32, casing: "lower", prefix: "" }),
    timestamp,
    platform: project.platform,
    environment: pickEnvironment(),
    release: pickRelease(),
    message: { formatted: route },
    contexts: {
      trace: {
        trace_id: faker.string.hexadecimal({ length: 32, casing: "lower", prefix: "" }),
        span_id: faker.string.hexadecimal({ length: 16, casing: "lower" }),
      },
    },
  }
}

const BREADCRUMBS: Record<DemoProject["kind"], readonly { category: string; message: string }[]> = {
  web: [
    { category: "navigation", message: "/products" },
    { category: "ui.click", message: "button.add-to-cart" },
    { category: "http", message: "POST /api/cart 200" },
    { category: "ui.click", message: "button.checkout" },
    { category: "http", message: "POST /api/checkout 500" },
  ],
  api: [
    { category: "http", message: "GET /api/orders 200" },
    { category: "query", message: "SELECT orders WHERE id = $1" },
    { category: "http", message: "POST /api/payments/charge 500" },
  ],
  worker: [
    { category: "queue", message: "job.processInvoice claimed" },
    { category: "console", message: "loaded invoice batch" },
    { category: "http", message: "POST /internal/ledger 500" },
  ],
}

const BREADCRUMB_INTERVAL_SECONDS = 12

const breadcrumbsFor = (kind: DemoProject["kind"], timestamp: number) => {
  const templates = BREADCRUMBS[kind]
  return templates.map((template, index) => ({
    timestamp: timestamp - (templates.length - index) * BREADCRUMB_INTERVAL_SECONDS,
    type: "default",
    category: template.category,
    level: "info",
    message: template.message,
  }))
}

const isRawEvent = (value: unknown): value is RawEvent =>
  typeof value === "object" && value !== null

const transactions: Record<DemoProject["kind"], string> = {
  web: "/checkout",
  worker: "/internal/ledger",
  api: "/v1/orders",
}

const withPayloadExtras = (raw: RawEvent, kind: DemoProject["kind"]): RawEvent => {
  const timestamp = typeof raw.timestamp === "number" ? raw.timestamp : 0
  const tags = Object.fromEntries(
    Object.entries({
      environment: raw.environment,
      release: raw.release,
      platform: raw.platform,
      server_name: `worker-${faker.number.int({ min: 1, max: 9 })}`,
      runtime: "node v22.11.0",
      browser: "Chrome 141",
    }).filter(([, value]) => value !== undefined),
  )
  const contexts: RawEvent = isRawEvent(raw.contexts) ? raw.contexts : {}
  return {
    ...raw,
    breadcrumbs: breadcrumbsFor(kind, timestamp),
    extra: {
      requestId: faker.string.uuid(),
      queue: kind === "worker" ? "invoice-batch" : "web",
      retries: faker.number.int({ min: 0, max: 5 }),
    },
    tags,
    transaction: transactions[kind],
    request: { url: tags.url ?? `https://shop.example.com/${kind}` },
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

const ISSUE_PRIORITIES = ["high", "medium", "low"] as const

const statusForIndex = (index: number) => {
  const slot = index % 8
  return slot < 5 ? "unresolved" : slot < 7 ? "resolved" : "ignored"
}

export const seedProjectEvents = Effect.fn("demo.seedProjectEvents")(function* (
  project: DemoProject,
  identity: DemoIdentity,
  issueCount: number,
) {
  const events = yield* EventManager
  const issues = yield* IssueStore
  const database = yield* Database
  const now = Math.floor(DateTime.toEpochMillis(yield* DateTime.now) / 1000)
  const templates = faker.helpers.shuffle([...TEMPLATES[project.kind]])
  const toProjectEvent = Effect.fn("demo.projectEvent")(function* (
    encoded: RawEvent,
    event: Event,
  ) {
    return {
      project_id: yield* decodeProjectId(project.id).pipe(Effect.orDie),
      event,
      raw: withPayloadExtras(encoded, project.kind),
    } satisfies ProjectEvent
  })
  let eventTotal = 0
  const plans: { issueId: string; index: number }[] = []

  for (let index = 0; index < issueCount; index += 1) {
    const template = templates[index % templates.length]
    if (template === undefined) continue
    const variant = Math.floor(index / templates.length)
    const firstSeen =
      now - Math.floor((issueCount - index) * 12 * 3600 + faker.number.int({ min: 0, max: 3600 }))
    const count = faker.number.int({ min: 4, max: 11 })
    const timestamps = Array.from({ length: count }, () =>
      Math.floor(firstSeen + faker.number.float() * (now - firstSeen)),
    ).toSorted((a, b) => a - b)
    let issueId: Option.Option<string> = Option.none()
    for (const timestamp of timestamps) {
      const encoded = makeErrorEvent(
        project,
        template,
        timestamp,
        faker.number.int({ min: 0, max: 6 }),
        variant,
      )
      const event = yield* decodeEvent(encoded).pipe(Effect.orDie)
      const result = yield* events.save(yield* toProjectEvent(encoded, event), {
        receivedAt: timestamp,
        configRevision: 1,
        complete: Option.none(),
        projectRoot: Option.none(),
      })
      eventTotal += 1
      if (result.kind === "stored" && Option.isNone(issueId)) issueId = Option.some(result.issueId)
    }
    if (Option.isSome(issueId) && !plans.some((plan) => plan.issueId === issueId.value))
      plans.push({ issueId: issueId.value, index })
  }

  for (const route of TRANSACTION_ROUTES[project.kind]) {
    const timestamp = now - faker.number.int({ min: 60, max: 7200 })
    const encoded = makeTransactionEvent(project, route, timestamp)
    const event = yield* decodeEvent(encoded).pipe(Effect.orDie)
    yield* events.save(yield* toProjectEvent(encoded, event), {
      receivedAt: timestamp,
      configRevision: 1,
      complete: Option.none(),
      projectRoot: Option.none(),
    })
    eventTotal += 1
  }

  const assignees = [
    identity.ownerId,
    identity.userIds["manager@watchpost.dev"],
    identity.userIds["member-a@watchpost.dev"],
    identity.userIds["member-b@watchpost.dev"],
  ]
  const projectId = yield* decodeProjectId(project.id).pipe(Effect.orDie)
  for (const plan of plans) {
    const priority = ISSUE_PRIORITIES[plan.index % ISSUE_PRIORITIES.length] ?? "medium"
    const assigneeId =
      plan.index % 3 === 1
        ? Option.none()
        : Option.fromUndefinedOr(assignees[plan.index % assignees.length])
    yield* database.transaction(
      Effect.gen(function* () {
        const issueId = yield* decodeIssueId(plan.issueId).pipe(Effect.orDie)
        yield* issues.setPriority(projectId, issueId, priority, identity.ownerId)
        yield* issues.setAssignee(projectId, issueId, assigneeId, identity.ownerId)
        yield* issues.setStatus(
          projectId,
          issueId,
          statusForIndex(plan.index),
          identity.ownerId,
          Option.none(),
        )
      }),
    )
  }
  return { issues: plans.length, events: eventTotal }
})
