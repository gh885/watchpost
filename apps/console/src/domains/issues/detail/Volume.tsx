import { useTranslation } from "react-i18next"

import type { VolumeSnapshot } from "#/domains/issues/detail/demo.ts"

function VolumeStat({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="console-issue-detail-volume-stat">
      <span className="console-issue-detail-volume-stat-label">{label}</span>
      <span className="console-issue-detail-volume-stat-value">{value}</span>
    </div>
  )
}

export function IssueEventVolume({ volume }: { readonly volume: VolumeSnapshot }) {
  const { t } = useTranslation("issues")
  return (
    <section className="console-issue-detail-volume" aria-label={t("detail.volume.label")}>
      <div className="console-issue-detail-volume-stats">
        <VolumeStat label={t("detail.volume.events")} value={volume.events} />
        <VolumeStat label={t("detail.volume.users")} value={volume.users} />
      </div>
      <div className="console-issue-detail-volume-chart">
        <p className="console-issue-detail-volume-legend">
          <span className="console-issue-detail-volume-legend-dot" aria-hidden="true" />
          {t("detail.volume.releases")}
        </p>
        <div className="console-issue-detail-volume-plot" aria-hidden="true">
          <div className="console-issue-detail-volume-axis">
            {volume.ticks.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </div>
          <div className="console-issue-detail-volume-area">
            <div className="console-issue-detail-volume-grid">
              {volume.ticks.map((tick, index) => (
                <span key={tick} data-baseline={index === volume.ticks.length - 1} />
              ))}
            </div>
            <div className="console-issue-detail-volume-bars">
              {Array.from({ length: volume.buckets }, (_, bucket) => {
                const bar = volume.bars.find((item) => item.bucket === bucket)
                return (
                  <span key={bucket} className="console-issue-detail-volume-slot">
                    {bar === undefined ? null : (
                      <span className="console-issue-detail-volume-cluster">
                        {bar.bars.map((item, index) => (
                          <span
                            key={`${item.tone}-${index}`}
                            className="console-issue-detail-volume-bar"
                            data-tone={item.tone}
                            style={{ blockSize: `${item.percent}%` }}
                          />
                        ))}
                      </span>
                    )}
                  </span>
                )
              })}
            </div>
          </div>
        </div>
        <div className="console-issue-detail-volume-axis-labels" aria-hidden="true">
          {volume.labels.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      </div>
    </section>
  )
}
