import { useTranslation } from "react-i18next"

import type { VolumeSnapshot } from "#/domains/issues/detail/demo.ts"

export function IssueEventVolume({ volume }: { readonly volume: VolumeSnapshot }) {
  const { t } = useTranslation("issues")
  return (
    <section
      className="console-issue-detail-volume grid min-w-0 flex-1 rounded-md border bg-background"
      aria-label={t("detail.volume.label")}
    >
      <div className="flex flex-col gap-1.5 py-3 pr-1 pl-3">
        {[
          [t("detail.volume.events"), volume.events],
          [t("detail.volume.users"), volume.users],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col gap-1 rounded-md border px-2 py-1 leading-tight"
          >
            <span className="text-xs leading-3.5 font-medium text-foreground">{label}</span>
            <span className="text-base leading-tight font-medium text-foreground">{value}</span>
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-col py-1.5 pr-2">
        <p className="console-issue-detail-volume-legend mt-1 flex shrink-0 items-center justify-end gap-1 text-foreground">
          <span className="size-1.5 rounded-full bg-muted-foreground" aria-hidden="true" />
          {t("detail.volume.releases")}
        </p>
        <div className="flex min-h-0 flex-1" aria-hidden="true">
          <div className="flex w-6.25 shrink-0 flex-col items-end justify-between pr-1.5 text-xs leading-none text-muted-foreground">
            {volume.ticks.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="console-issue-detail-volume-grid absolute inset-0 flex flex-col justify-between">
              {volume.ticks.map((tick, index) => (
                <span key={tick} data-baseline={index === volume.ticks.length - 1} />
              ))}
            </div>
            <div className="absolute inset-0 flex items-end">
              {Array.from({ length: volume.buckets }, (_, bucket) => {
                const bar = volume.bars.find((item) => item.bucket === bucket)
                return (
                  <span
                    key={bucket}
                    className="flex h-full min-w-0 flex-1 items-end justify-center"
                  >
                    {bar !== undefined && (
                      <span className="flex h-full items-end gap-0.5">
                        {bar.bars.map((item, index) => (
                          <span
                            key={`${item.tone}-${index}`}
                            className="w-1.25 rounded-t-2xs bg-border-muted data-[tone=error]:bg-chart-3"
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
        <div
          className="mt-2 grid h-3.5 shrink-0 grid-cols-4 items-end pl-6.25 text-xs leading-3.5 text-foreground"
          aria-hidden="true"
        >
          {volume.labels.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      </div>
    </section>
  )
}
