import { IconExpand } from "@sentry/icons/expand"
import { IconInfo } from "@sentry/icons/info"
import { type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Item,
  ItemActions,
  ItemTitle,
  Separator,
  Textarea,
} from "@/index.ts"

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
  return (
    <Accordion defaultValue={[id]}>
      <AccordionItem value={id}>
        <AccordionTrigger>
          <span>{title}</span>
          {aside}
        </AccordionTrigger>
        <AccordionContent>
          <div className="console-issue-detail-rail-content">{children}</div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

export function IssueDetailRail() {
  const { t } = useTranslation("issues")
  const seen = [
    {
      id: "lastSeen",
      label: t("detail.rail.lastSeen"),
      value: t("detail.rail.lastSeenValue"),
      release: "2.14.0",
    },
    {
      id: "firstSeen",
      label: t("detail.rail.firstSeen"),
      value: t("detail.rail.firstSeenValue"),
      release: "2.14.0",
    },
  ] as const
  return (
    <aside className="console-issue-detail-rail" id="issue-detail-rail">
      <div className="console-issue-detail-seen">
        {seen.map((item) => (
          <div key={item.id} className="console-issue-detail-seen-group">
            <p className="console-issue-detail-seen-row">
              <span className="console-issue-detail-seen-label">{item.label}</span>
              <span>{item.value}</span>
            </p>
            <p className="console-issue-detail-seen-release">
              <span>{t("detail.rail.inRelease")}</span>
              <span className="console-issue-detail-seen-release-value">{item.release}</span>
            </p>
          </div>
        ))}
      </div>

      <Separator className="console-issue-detail-rail-divider" />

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

      <Separator className="console-issue-detail-rail-divider" />

      <Section id="links" title={t("detail.rail.externalLinks")}>
        <span className="console-issue-detail-rail-link">{t("detail.rail.externalLinksHint")}</span>
      </Section>

      <Separator className="console-issue-detail-rail-divider" />

      <Section id="activity" title={t("detail.rail.activity")}>
        <div className="console-issue-detail-activity">
          <Textarea
            aria-label={t("detail.rail.addComment")}
            placeholder={t("detail.rail.addComment")}
            rows={2}
          />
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

      <Separator className="console-issue-detail-rail-divider" />

      <Item size="xs">
        <ItemTitle>{t("detail.rail.similar")}</ItemTitle>
        <ItemActions className="ml-auto">
          <Button size="xs" variant="ghost">
            {t("detail.rail.view")}
          </Button>
        </ItemActions>
      </Item>

      <Separator className="console-issue-detail-rail-divider" />

      <Item size="xs">
        <ItemTitle>{t("detail.rail.merged")}</ItemTitle>
        <ItemActions className="ml-auto">
          <Button size="xs" variant="ghost">
            {t("detail.rail.view")}
          </Button>
        </ItemActions>
      </Item>

      <Separator className="console-issue-detail-rail-divider" />
    </aside>
  )
}
