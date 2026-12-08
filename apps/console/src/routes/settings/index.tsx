import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
} from "@watchpost/ui"

import { PageHeader } from "#/layout/PageHeader.tsx"
import { API_BASE_URL } from "#/shared/lib/env.ts"

export const Route = createFileRoute("/settings/")({
  head: ({ match }) => {
    const { t } = match.context.i18n

    return {
      meta: [
        {
          title: t("app:pageTitle", { app: t("app:title"), page: t("settings:title") }),
        },
      ],
    }
  },
  component: SettingsRoute,
})

function SettingsRoute() {
  const { t } = useTranslation("settings")
  const { t: tc } = useTranslation("common")

  return (
    <>
      <PageHeader title={t("title")} />

      <div className="max-md:flex-none max-md:overflow-y-visible min-h-0 overflow-y-auto overscroll-contain flex flex-1 flex-col gap-4 p-4">
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>{t("credentials.title")}</CardTitle>
            <CardDescription>{t("credentials.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="api-base-url">{t("api.label")}</FieldLabel>
                <Input id="api-base-url" defaultValue={API_BASE_URL} readOnly />
                <FieldDescription>{t("api.description")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="project-id">{t("project.label")}</FieldLabel>
                <Input id="project-id" placeholder={t("project.placeholder")} />
              </Field>
              <Field>
                <FieldLabel htmlFor="token">{t("token.label")}</FieldLabel>
                <Input id="token" type="password" placeholder={t("token.placeholder")} />
                <FieldDescription>{t("token.description")}</FieldDescription>
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end">
            <Button
              size="sm"
              onClick={() => {
                toast(t("save.unavailable"))
              }}
            >
              {tc("actions.save")}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </>
  )
}
