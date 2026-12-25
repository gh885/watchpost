import "#/styles.css"
import { ProjectIdSchema, StoredEventSchema, type StoredEvent } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { page, type Locator } from "vite-plus/test/browser"

import { EventBody } from "#/domains/events/detail/EventBody.tsx"
import { getI18n } from "#/shared/i18n/i18n.ts"

const STICKY_OFFSET = 136

const eventId = "a1000000000040008000000000000001"
const issueId = "b1000000-0000-4000-8000-000000000001"
const projectId = Option.getOrThrow(Schema.decodeOption(ProjectIdSchema)("project-1"))

const storedEvent = (): StoredEvent =>
  Option.getOrThrow(
    Schema.decodeOption(StoredEventSchema)({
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
let i18n: ReturnType<typeof getI18n>

beforeEach(async () => {
  await document.fonts.ready
  i18n = getI18n()
  window.localStorage.clear()
  window.history.replaceState(null, "", "/")
  host = document.createElement("div")
  document.body.append(host)
  reactRoot = createRoot(host)
})

afterEach(() => {
  reactRoot.unmount()
  host.remove()
})

const renderBody = async (): Promise<Locator> => {
  reactRoot.render(
    <div
      data-testid="scroll-container"
      className="overflow-y-auto overscroll-contain scroll-pt-34"
      style={{ height: "500px" }}
    >
      <div style={{ height: "320px" }} />
      <div className="console-issue-detail flex min-h-full flex-col bg-card">
        <EventBody event={storedEvent()} projectId={projectId} onShowTag={() => undefined} />
      </div>
      <div style={{ height: "600px" }} />
    </div>,
  )
  const container = page.getByTestId("scroll-container")
  await expect.element(container).toBeVisible()
  return container
}

const clickJump = async (name: string): Promise<void> => {
  await page
    .getByRole("navigation", { name: i18n.t("issues:detail.event.jumpTo") })
    .getByRole("link", { name })
    .click()
}

const alignmentError = (container: Locator, target: Locator): number =>
  target.element().getBoundingClientRect().top -
  container.element().getBoundingClientRect().top -
  STICKY_OFFSET

const expectAligned = async (container: Locator, target: Locator): Promise<void> => {
  await expect
    .poll(() => Math.abs(alignmentError(container, target)), { timeout: 2_000 })
    .toBeLessThan(1)
}

describe("Issue 详情页 jump to 定位", () => {
  it("点击跳转后目标区块对齐 sticky 头部下方，不被 scroll-padding 重复偏移", async () => {
    const highlightsLabel = i18n.t("issues:detail.event.highlights")
    const container = await renderBody()
    await clickJump(highlightsLabel)
    await expectAligned(container, page.getByRole("region", { name: highlightsLabel }))
  })

  it("跳过后面的 deferred 区块时也落在准确位置", async () => {
    const contextLabel = i18n.t("issues:detail.event.context")
    const container = await renderBody()
    await clickJump(contextLabel)
    await expectAligned(container, page.getByRole("region", { name: contextLabel }))
  })

  it("目标区块折叠时点击跳转会展开并正确定位", async () => {
    const contextLabel = i18n.t("issues:detail.event.context")
    const container = await renderBody()
    const target = page.getByRole("region", { name: contextLabel })
    const collapseButton = target.getByRole("button", {
      name: i18n.t("issues:detail.event.collapseSection", { title: contextLabel }),
    })
    await collapseButton.click()
    const expandButton = target.getByRole("button", {
      name: i18n.t("issues:detail.event.expandSection", { title: contextLabel }),
    })
    await expect.element(expandButton).toHaveAttribute("aria-expanded", "false")
    await clickJump(contextLabel)
    await expect.element(collapseButton).toHaveAttribute("aria-expanded", "true")
    await expectAligned(container, target)
  })
})
