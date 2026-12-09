import { IconChevron } from "@sentry/icons/chevron"
import { IconExpand } from "@sentry/icons/expand"
import { IconInfo } from "@sentry/icons/info"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, InputGroup, InputGroupInput } from "@/index.ts"

const SEEN = [
  { key: "lastSeen", value: "lastSeenValue", release: "2.14.0" },
  { key: "firstSeen", value: "firstSeenValue", release: "2.14.0" },
] as const

function Section({
  id,
  title,
  aside,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly aside?: ReactNode
  readonly children: ReactNode
}) {
  const [open, setOpen] = useState(true)
  return (
    <section className="console-issue-detail-rail-section">
      <h2 className="console-issue-detail-rail-heading">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`issue-detail-rail-${id}`}
          className="console-issue-detail-rail-toggle"
          onClick={() => {
            setOpen(!open)
          }}
        >
          <IconChevron aria-hidden="true" size="xs" direction={open ? "down" : "right"} />
          <span>{title}</span>
          {aside}
        </button>
      </h2>
      <div
        id={`issue-detail-rail-${id}`}
        className="console-issue-detail-rail-content"
        hidden={!open}
      >
        {children}
      </div>
    </section>
  )
}

export function IssueDetailRail() {
  const { t } = useTranslation("issues")
  return (
    <aside className="console-issue-detail-rail" id="issue-detail-rail">
      <div className="console-issue-detail-seen">
        {SEEN.map((item) => (
          <div key={item.key} className="console-issue-detail-seen-group">
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-seen-label">
                {t(`detail.rail.${item.key}`)}
              </span>
              <span>{t(`detail.rail.${item.value}`)}</span>
            </p>
            <p className="console-issue-detail-seen-release">
              <span>{t("detail.rail.inRelease")}</span>
              <span className="console-issue-detail-seen-release-value">{item.release}</span>
            </p>
          </div>
        ))}
      </div>

      <hr className="console-issue-detail-rail-divider" />

      <Section
        id="seer"
        title={t("detail.rail.seerAutofix")}
        aside={<IconInfo aria-hidden="true" size="sm" className="console-issue-detail-rail-info" />}
      >
        <div className="console-issue-detail-seer">
          <p className="console-issue-detail-seer-title">{t("detail.rail.seerTitle")}</p>
          <p className="console-issue-detail-seer-text">{t("detail.rail.seerText")}</p>
          <div>
            <Button size="sm" variant="outline">
              <IconExpand aria-hidden="true" size="xs" />
              {t("detail.rail.seerAction")}
            </Button>
          </div>
        </div>
      </Section>

      <hr className="console-issue-detail-rail-divider" />

      <Section id="links" title={t("detail.rail.externalLinks")}>
        <span className="console-issue-detail-rail-link">{t("detail.rail.externalLinksHint")}</span>
      </Section>

      <hr className="console-issue-detail-rail-divider" />

      <Section id="activity" title={t("detail.rail.activity")}>
        <div className="console-issue-detail-activity">
          <InputGroup>
            <InputGroupInput
              aria-label={t("detail.rail.addComment")}
              placeholder={t("detail.rail.addComment")}
            />
          </InputGroup>
          <div className="console-issue-detail-activity-item">
            <span className="console-issue-detail-activity-avatar" aria-hidden="true" />
            <div className="console-issue-detail-activity-content">
              <p className="console-issue-detail-activity-text">
                <strong>{t("detail.rail.firstSeen")}</strong>{" "}
                <span>{t("detail.rail.withPriority")}</span>
                <span className="console-issue-detail-activity-badge">
                  {t("detail.rail.priorityHigh")}
                </span>
              </p>
              <p className="console-issue-detail-activity-time">{t("detail.rail.timeAgo")}</p>
            </div>
          </div>
          <div>
            <Button size="xs" variant="outline">
              {t("detail.rail.expand")}
            </Button>
          </div>
        </div>
      </Section>

      <hr className="console-issue-detail-rail-divider" />

      <div className="console-issue-detail-rail-row">
        <h2 className="console-issue-detail-rail-title">{t("detail.rail.similar")}</h2>
        <button type="button" className="console-issue-detail-rail-view">
          {t("detail.rail.view")}
        </button>
      </div>

      <hr className="console-issue-detail-rail-divider" />

      <div className="console-issue-detail-rail-row">
        <h2 className="console-issue-detail-rail-title">{t("detail.rail.merged")}</h2>
        <button type="button" className="console-issue-detail-rail-view">
          {t("detail.rail.view")}
        </button>
      </div>

      <hr className="console-issue-detail-rail-divider" />
    </aside>
  )
}
