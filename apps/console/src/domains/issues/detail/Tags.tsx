import { useTranslation } from "react-i18next"

import type { TagStat } from "#/domains/issues/detail/demo.ts"

export function IssueTagsPanel({ tags }: { readonly tags: readonly TagStat[] }) {
  const { t } = useTranslation("issues")
  return (
    <section className="console-issue-detail-tags" aria-label={t("detail.tags.label")}>
      <div className="console-issue-detail-tag-list">
        {tags.map((tag) => (
          <div key={tag.key} className="console-issue-detail-tag-row">
            <span className="console-issue-detail-tag-key">{tag.key}</span>
            <span className="console-issue-detail-tag-track">
              <span
                className="console-issue-detail-tag-fill"
                style={{ inlineSize: `${tag.percent}%` }}
              />
            </span>
            <span className="console-issue-detail-tag-value">
              <span className="console-issue-detail-tag-percent">{tag.percent}%</span>
              <span className="console-issue-detail-tag-top">{tag.value}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="console-issue-detail-tag-link">{t("detail.tags.viewAll")}</p>
    </section>
  )
}
