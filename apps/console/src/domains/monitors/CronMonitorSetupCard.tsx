import { useQuery } from "@tanstack/react-query"
import type { CronMonitor, ProjectId } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { projectKeyQueries } from "#/domains/projects/queries.ts"
import { Button } from "@/components/ui/button.tsx"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx"

import { buildCurlSnippet, buildSdkSnippet } from "./snippets.ts"

function CopyableCode({ code }: { readonly code: string }) {
  const { t } = useTranslation("monitors")
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    window.setTimeout(() => {
      setCopied(false)
    }, 1500)
  }

  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
      <div className="absolute top-2 right-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void handleCopy()
          }}
        >
          {copied ? t("actions.copied") : t("actions.copy")}
        </Button>
      </div>
    </div>
  )
}

export function CronMonitorSetupCard({
  projectId,
  monitor,
}: {
  readonly projectId: ProjectId
  readonly monitor: CronMonitor
}) {
  const { t } = useTranslation("monitors")
  const keysQuery = useQuery(projectKeyQueries.list(projectId))
  const activeKey = keysQuery.data?.keys.find((key) => key.enabled)

  if (activeKey === undefined) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("setup.sdkTitle")}</CardTitle>
          <CardDescription>{t("setup.noKey")}</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("setup.sdkTitle")}</CardTitle>
          <CardDescription>{t("setup.sdkDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <CopyableCode code={buildSdkSnippet(monitor, activeKey.dsn)} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("setup.curlTitle")}</CardTitle>
          <CardDescription>{t("setup.curlDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <CopyableCode code={buildCurlSnippet(monitor, projectId, activeKey.dsn)} />
        </CardContent>
      </Card>
    </div>
  )
}
