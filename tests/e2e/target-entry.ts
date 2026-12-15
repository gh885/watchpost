import * as Sentry from "@sentry/browser"

type ProbeRequest = {
  readonly url: string
  readonly status: number
  readonly rateLimits: string | null
  readonly retryAfter: string | null
}

type ProbeResult = {
  readonly eventId: string
  readonly requests: readonly ProbeRequest[]
}

let activeProbeRequests: ProbeRequest[] | undefined
let lastCapturedEventId = ""
let pendingFlush: Promise<boolean> = Promise.resolve(true)
let configuredFailureDetail = "card-declined-smoke"

const isEventEnvelopeBody = (body: RequestInit["body"]): boolean => {
  if (typeof body === "string") return body.includes('"type":"event"')
  if (body instanceof Uint8Array) {
    return new TextDecoder().decode(body).includes('"type":"event"')
  }
  return false
}

const probedFetch: typeof globalThis.fetch = async (input, init) => {
  const response = await globalThis.fetch(input, init)
  const url =
    typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
  if (
    activeProbeRequests !== undefined &&
    url.includes("/envelope/") &&
    isEventEnvelopeBody(init?.body)
  ) {
    activeProbeRequests.push({
      url,
      status: response.status,
      rateLimits: response.headers.get("x-sentry-rate-limits"),
      retryAfter: response.headers.get("retry-after"),
    })
  }
  return response
}

function calculateCartTotal(items: readonly number[], failureDetail: string): number {
  const subtotal = items.reduce((sum, item) => sum + item, 0)
  if (subtotal < 0 || failureDetail.length > 0) {
    throw new Error(`CheckoutPaymentRejected: ${failureDetail}`)
  }
  return subtotal
}

function submitOrderPayment(failureDetail: string): number {
  const lineItems = [199, 299, 502]
  return calculateCartTotal(lineItems, failureDetail)
}

function handlePaymentSubmitClick(): void {
  try {
    submitOrderPayment(configuredFailureDetail)
  } catch (error) {
    lastCapturedEventId = Sentry.captureException(error)
    pendingFlush = Sentry.flush(10_000)
  }
}

const crashButton = document.getElementById("crash-btn")
if (crashButton !== null) {
  crashButton.addEventListener("click", handlePaymentSubmitClick)
}

const targetApi = {
  init(config: {
    readonly dsn: string
    readonly release: string
    readonly environment: string
    readonly failureDetail?: string
  }): void {
    configuredFailureDetail = config.failureDetail ?? "card-declined-smoke"
    Sentry.init({
      dsn: config.dsn,
      release: config.release,
      environment: config.environment,
      sendClientReports: true,
      transport: (options) => Sentry.makeFetchTransport(options, probedFetch),
    })
    Sentry.setUser({
      id: "browser-user-42",
      username: "checkout-operator",
      email: "operator@acme.test",
    })
    Sentry.setTag("flow", "checkout")
    Sentry.setTag("tier", "smoke")
    Sentry.addBreadcrumb({
      category: "ui.click",
      message: "clicked submit payment button",
      level: "info",
    })
  },

  async waitLastCrashEventId(): Promise<string> {
    await pendingFlush
    return lastCapturedEventId
  },

  async captureWithFetchProbe(message: string): Promise<ProbeResult> {
    const requests: ProbeRequest[] = []
    activeProbeRequests = requests
    try {
      const eventId = Sentry.captureException(new Error(message))
      await Sentry.flush(5_000)
      return { eventId, requests }
    } finally {
      activeProbeRequests = undefined
    }
  },
}

Object.assign(globalThis, { watchpostTarget: targetApi })
