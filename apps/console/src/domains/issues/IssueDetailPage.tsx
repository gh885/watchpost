import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconClock } from "@sentry/icons/clock"
import { IconIssues } from "@sentry/icons/issues"
import { IconTag } from "@sentry/icons/tag"
import { useTranslation } from "react-i18next"

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@watchpost/ui"

import { PageHeader } from "#/layout/PageHeader.tsx"

export function IssueDetailPage({ issueId }: { readonly issueId: string }) {
  const { t } = useTranslation("issues")

  return (
    <>
      <PageHeader
        crumbs={[t("title")]}
        title={issueId}
        actions={
          <>
            <Button size="xs">
              <IconCheckmark aria-hidden="true" />
              {t("detail.actions.resolve")}
            </Button>
            <Button variant="outline" size="xs">
              <IconIssues aria-hidden="true" />
              {t("detail.actions.archive")}
            </Button>
            <Button variant="outline" size="xs">
              <IconClock aria-hidden="true" />
              {t("detail.actions.snooze")}
            </Button>
          </>
        }
      />

      <div className="max-md:flex-none max-md:overflow-y-visible min-h-0 overflow-y-auto overscroll-contain flex flex-1 flex-col gap-4 p-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Badge variant="destructive">{t("detail.level.error")}</Badge>
              <span className="truncate">{t("detail.placeholder.title")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{issueId}</span>
            <Separator orientation="vertical" className="h-3" />
            <span>{t("detail.placeholder.meta")}</span>
          </CardContent>
        </Card>

        <Tabs defaultValue="events">
          <TabsList variant="line">
            <TabsTrigger value="events">{t("detail.tabs.events")}</TabsTrigger>
            <TabsTrigger value="tags">{t("detail.tabs.tags")}</TabsTrigger>
            <TabsTrigger value="context">{t("detail.tabs.context")}</TabsTrigger>
          </TabsList>
          <TabsContent value="events">
            <Placeholder
              icon={<IconClock aria-hidden="true" />}
              title={t("detail.placeholder.events")}
            />
          </TabsContent>
          <TabsContent value="tags">
            <Placeholder
              icon={<IconTag aria-hidden="true" />}
              title={t("detail.placeholder.tags")}
            />
          </TabsContent>
          <TabsContent value="context">
            <Placeholder
              icon={<IconTag aria-hidden="true" />}
              title={t("detail.placeholder.context")}
            />
          </TabsContent>
        </Tabs>
      </div>
    </>
  )
}

function Placeholder({ icon, title }: { readonly icon: React.ReactNode; readonly title: string }) {
  const { t } = useTranslation("issues")

  return (
    <Card>
      <CardContent>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">{icon}</EmptyMedia>
            <EmptyTitle>{title}</EmptyTitle>
            <EmptyDescription>{t("detail.placeholder.description")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </CardContent>
    </Card>
  )
}
