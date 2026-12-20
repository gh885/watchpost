import "#/styles.css"
import { StoredEventSchema, type StoredEvent } from "@watchpost/contract"
import { Effect, Schema } from "effect"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"

import { EventBody } from "#/domains/events/detail/EventBody.tsx"
import { getI18n } from "#/shared/i18n/i18n.ts"

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

const STICKY_OFFSET = 136

const eventId = "a1000000000040008000000000000001"
const issueId = "b1000000-0000-4000-8000-000000000001"

const storedEvent = (): StoredEvent =>
  Effect.runSync(
    Schema.decodeEffect(StoredEventSchema)({
      event: {
        type: "error",
        event_id: eventId,
        timestamp: 1_700_000_000,
        level: "error",
        platform: "javascript",
        environment: "production",
        release: "web@1.0.0",
        message: { formatted: "jump-test" },
      },
      raw: {
        message: "jump-test",
        level: "error",
        platform: "javascript",
        environment: "production",
        release: "web@1.0.0",
        tags: Object.fromEntries(
          Array.from({ length: 80 }, (_, index) => [
            `tag-${String(index).padStart(2, "0")}`,
            `value-${index}`,
          ]),
        ),
        contexts: {
          app: { name: "console", version: "1.0.0" },
          browser: { name: "Chrome", version: "120" },
        },
        extra: { note: "deferred-section" },
      },
      issue_id: issueId,
      received_at: 1_700_000_001,
      config_revision: 0,
      grouping: {
        strategy: "stacktrace:2026-12-03",
        source: "default",
        components: ["jump-test"],
        hash: "jump-test-hash",
      },
    }),
  )

let host: HTMLDivElement
let reactRoot: Root

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await document.fonts.ready
  getI18n()
  window.localStorage.clear()
  window.history.replaceState(null, "", "/")
  host = document.createElement("div")
  document.body.append(host)
  reactRoot = createRoot(host)
})

afterEach(() => {
  act(() => {
    reactRoot.unmount()
  })
  host.remove()
})

const requiredHtml = (parent: ParentNode, selector: string): HTMLElement => {
  const element = parent.querySelector<HTMLElement>(selector)
  if (element === null) throw new Error(`找不到元素：${selector}`)
  return element
}

const requiredAnchor = (parent: ParentNode, selector: string): HTMLAnchorElement => {
  const element = parent.querySelector<HTMLAnchorElement>(selector)
  if (element === null) throw new Error(`找不到链接：${selector}`)
  return element
}

const requiredButton = (parent: ParentNode, selector: string): HTMLButtonElement => {
  const element = parent.querySelector<HTMLButtonElement>(selector)
  if (element === null) throw new Error(`找不到按钮：${selector}`)
  return element
}

const renderBody = (): HTMLElement => {
  act(() => {
    reactRoot.render(
      <div
        data-testid="scroll-container"
        className="overflow-y-auto overscroll-contain scroll-pt-34"
        style={{ height: "500px" }}
      >
        <div style={{ height: "320px" }} />
        <div className="console-issue-detail flex min-h-full flex-col bg-card">
          <EventBody event={storedEvent()} projectId="project-1" onShowTag={() => undefined} />
        </div>
        <div style={{ height: "600px" }} />
      </div>,
    )
  })
  return requiredHtml(host, '[data-testid="scroll-container"]')
}

const clickJump = (id: string): void => {
  const link = requiredAnchor(host, `a[href="#${id}"]`)
  act(() => {
    link.click()
  })
}

const alignmentError = (container: HTMLElement, target: HTMLElement): number =>
  target.getBoundingClientRect().top - container.getBoundingClientRect().top - STICKY_OFFSET

const expectAligned = async (container: HTMLElement, target: HTMLElement): Promise<void> => {
  await expect
    .poll(() => Math.abs(alignmentError(container, target)), { timeout: 2_000 })
    .toBeLessThan(1)
}

describe("Issue 详情页 jump to 定位", () => {
  it("点击跳转后目标区块对齐 sticky 头部下方，不被 scroll-padding 重复偏移", async () => {
    const container = renderBody()
    clickJump("highlights")
    const target = requiredHtml(container, "#highlights")
    await expectAligned(container, target)
  })

  it("跳过后面的 deferred 区块时也落在准确位置", async () => {
    const container = renderBody()
    clickJump("context")
    const target = requiredHtml(container, "#context")
    await expectAligned(container, target)
  })

  it("目标区块折叠时点击跳转会展开并正确定位", async () => {
    const container = renderBody()
    const target = requiredHtml(container, "#context")
    const trigger = requiredButton(target, '[data-slot="event-section-trigger"]')
    act(() => {
      trigger.click()
    })
    expect(trigger.getAttribute("aria-expanded")).toBe("false")
    clickJump("context")
    await expect.poll(() => trigger.getAttribute("aria-expanded")).toBe("true")
    await expectAligned(container, target)
  })
})
