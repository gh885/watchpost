import { useTranslation } from "react-i18next"

export function IssueTrend({ peak, events }: { readonly peak: number; readonly events: number }) {
  const { t } = useTranslation("issues")

  return (
    <div className="console-trend-chart h-13 flex flex-col justify-center text-muted-foreground">
      <svg
        className="w-full h-9 overflow-visible"
        viewBox="0 0 159 36"
        preserveAspectRatio="none"
        role="img"
        aria-label={t("feed.trendLabel", { count: events })}
      >
        <path
          d={peak === 4 ? "M0 21.5H124" : peak === 3 ? "M0 24.5H124" : "M0 27H124"}
          stroke="currentColor"
          strokeDasharray="4 3"
          fill="none"
        />
        <path d="M0 31.5H124" className="console-trend-baseline" fill="none" />
        <path
          d={
            peak === 4
              ? "M112 32V22H115V32ZM117 32V27H120V32Z"
              : peak === 3
                ? "M112 32V24H115V32Z"
                : "M112 32V27H115V32Z"
          }
          className="console-trend-bars"
        />
        <text x="129" y={peak === 4 ? 24 : peak === 3 ? 27 : 30} fill="currentColor">
          {peak}
        </text>
      </svg>
      <span>{t("feed.new")}</span>
    </div>
  )
}
