import { barY, defineChart, group } from "@tanstack/charts"
import { scaleBand } from "@tanstack/charts/scales/band"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { scaleOrdinal } from "@tanstack/charts/scales/ordinal"
import { useTranslation } from "react-i18next"

import { CHART_THEME, Chart } from "@/components/chart/chart.tsx"

import type { VolumeSnapshot } from "./demo.ts"

type VolumeTone = VolumeSnapshot["bars"][number]["bars"][number]["tone"]

type VolumeDatum = {
  readonly bucket: number
  readonly slot: number
  readonly value: number
  readonly tone: VolumeTone
}

const TONE_DOMAIN: readonly VolumeTone[] = ["neutral", "error"]

const TONE_COLOR: Record<VolumeTone, string> = {
  neutral: "var(--color-border-muted)",
  error: "var(--color-chart-3)",
}

function buildVolumeChart(volume: VolumeSnapshot) {
  const sortedTicks = volume.ticks.toSorted((a, b) => a - b)
  const minTick = sortedTicks[0] ?? 0
  const maxTick = sortedTicks.at(-1) ?? 0
  const yDomainTop = maxTick > minTick ? maxTick : minTick + 1
  const buckets = Array.from({ length: volume.buckets }, (_, bucket) => bucket)
  const rows: VolumeDatum[] = []
  for (const entry of volume.bars) {
    entry.bars.forEach((item, slot) => {
      rows.push({
        bucket: entry.bucket,
        slot,
        value: (item.percent / 100) * yDomainTop,
        tone: item.tone,
      })
    })
  }

  const labelByBucket = new Map<number, string>()
  const labelCount = volume.labels.length
  if (volume.buckets > 0 && labelCount > 0) {
    volume.labels.forEach((label, index) => {
      const bucket =
        labelCount === 1 ? 0 : Math.round((index * (volume.buckets - 1)) / (labelCount - 1))
      labelByBucket.set(bucket, label)
    })
  }
  const xTickValues = [...labelByBucket.keys()]

  return defineChart({
    marks: [
      barY(rows, {
        x: "bucket",
        y: "value",
        z: "slot",
        color: "tone",
        layout: group({ padding: 0.15 }),
        radius: { end: 2 },
        maxThickness: 5,
      }),
    ],
    scales: {
      x: {
        scale: scaleBand<number>().domain(buckets).paddingInner(0.05).paddingOuter(0.02),
        axis: {
          line: {
            stroke: "var(--color-border)",
            strokeOpacity: 1,
          },
          ticks: {
            size: 0,
            padding: 6,
            values: xTickValues,
            format: (bucket: number) => labelByBucket.get(bucket) ?? "",
          },
          tickLabels: {
            fontSize: 12,
            opacity: 1,
            anchor: ({ index }) => {
              if (index === 0) return "start"
              return index === xTickValues.length - 1 ? "end" : "middle"
            },
            thin: { minGap: 16, priority: "ends" },
          },
        },
      },
      y: {
        scale: scaleLinear().domain([minTick, yDomainTop]),
        grid: {
          stroke: "var(--color-border)",
          strokeOpacity: 0.5,
        },
        axis: {
          line: false,
          ticks: {
            size: 0,
            padding: 6,
            values: sortedTicks,
            format: (value: number) => String(value),
          },
          tickLabels: {
            fontSize: 12,
            opacity: 1,
          },
        },
      },
    },
    color: {
      scale: scaleOrdinal<VolumeTone, string>()
        .domain(TONE_DOMAIN)
        .range(TONE_DOMAIN.map((tone) => TONE_COLOR[tone])),
    },
    margin: { top: 8, right: 4 },
    theme: CHART_THEME,
    pointer: false,
    keyboard: false,
    tooltip: false,
  })
}

export function IssueEventVolume({ volume }: { readonly volume: VolumeSnapshot }) {
  const { t } = useTranslation("issues")
  const definition = buildVolumeChart(volume)

  return (
    <section
      className="console-issue-detail-volume grid min-w-0 flex-1 rounded-md border bg-card"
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
        <p className="mt-1 flex shrink-0 items-center justify-end gap-1 text-micro leading-snug text-foreground">
          <span className="size-1.5 rounded-full bg-muted-foreground" aria-hidden="true" />
          {t("detail.volume.releases")}
        </p>
        <Chart
          definition={definition}
          height={96}
          initialWidth={480}
          tabIndex={-1}
          ariaLabel={t("detail.volume.label")}
        />
      </div>
    </section>
  )
}
