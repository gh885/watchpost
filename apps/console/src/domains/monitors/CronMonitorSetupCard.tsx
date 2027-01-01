import { useQuery } from "@tanstack/react-query"
import type { CronMonitor, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { projectKeyQueries } from "#/domains/projects/queries.ts"
import { QueryFallback, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block.tsx"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

import { buildCurlSnippet, buildSdkSnippet } from "./snippets.ts"

function CopyableCode({
  code,
  language,
}: {
  readonly code: string
  readonly language: "typescript" | "bash"
}) {
  const lines = useHighlightedCode(code, language)

  return (
    <CodeBlock>
      <CodeBlockActions>
        <CodeBlockCopyButton value={code} />
      </CodeBlockActions>
      <CodeBlockContent>
        {lines.map((line) => (
          <CodeBlockLine key={line.key}>{line.content}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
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
  if (keysQuery.data === undefined) return <QueryFallback query={keysQuery} />
  const activeKey = keysQuery.data.keys.find((key) => key.enabled)
  return (
    <div className="flex flex-col gap-4">
      {keysQuery.isRefetchError && <RefetchErrorBanner onRetry={() => keysQuery.refetch()} />}
      {activeKey === undefined ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("setup.sdkTitle")}</CardTitle>
            <CardDescription>{t("setup.noKey")}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t("setup.sdkTitle")}</CardTitle>
              <CardDescription>{t("setup.sdkDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <CopyableCode code={buildSdkSnippet(monitor, activeKey.dsn)} language="typescript" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("setup.curlTitle")}</CardTitle>
              <CardDescription>{t("setup.curlDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <CopyableCode
                code={buildCurlSnippet(monitor, projectId, activeKey.dsn)}
                language="bash"
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
