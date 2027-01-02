import { IconArrow } from "@sentry/icons/arrow"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Schema } from "effect"
import { useEffect, useEffectEvent, useState } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { pageHead } from "#/shared/router/route.ts"
import { createSearchParser } from "#/shared/router/search.ts"
import { filteredStringSchema, localizedStandardSchema } from "#/shared/schema.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"

const MIN_PASSWORD_LENGTH = 8
const REDIRECT_SECONDS = 3

const ResetPasswordSearchSchema = Schema.Struct({
  token: Schema.optionalKey(Schema.String),
})
const parseResetPasswordSearch = createSearchParser(ResetPasswordSearchSchema)

const passwordFieldSchema = filteredStringSchema((value) =>
  value.length < MIN_PASSWORD_LENGTH ? "tooShort" : true,
)

type ResetPasswordView =
  | { readonly kind: "editing"; readonly failed: boolean }
  | { readonly kind: "invalidToken" }
  | { readonly kind: "countdown"; readonly remaining: number }
  | { readonly kind: "redirecting" }

export const Route = createFileRoute("/_auth/reset-password")({
  validateSearch: parseResetPasswordSearch,
  remountDeps: ({ search }) => search.token,
  head: pageHead("app:auth.resetTitle"),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const search = Route.useSearch()
  const token = search.token ?? ""
  return <ResetPasswordContent token={token} />
}

function ResetPasswordContent({ token }: { readonly token: string }) {
  const { t } = useTranslation("app")
  const navigate = Route.useNavigate()
  const [view, setView] = useState<ResetPasswordView>(() =>
    token === "" ? { kind: "invalidToken" } : { kind: "editing", failed: false },
  )

  const redirectToLogin = useEffectEvent(() => {
    void navigate({ to: "/login" })
  })

  useEffect(() => {
    if (view.kind !== "countdown") return undefined
    const timer = window.setTimeout(() => {
      if (view.remaining <= 1) {
        setView({ kind: "redirecting" })
        redirectToLogin()
        return
      }
      setView({ kind: "countdown", remaining: view.remaining - 1 })
    }, 1000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [view])

  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      setView({ kind: "editing", failed: false })
      const result = await authClient.resetPassword({
        newPassword: value.password,
        token,
      })
      if (result.error) {
        setView(
          result.error.status === 400
            ? { kind: "invalidToken" }
            : { kind: "editing", failed: true },
        )
        return
      }
      setView({ kind: "countdown", remaining: REDIRECT_SECONDS })
    },
  })

  const backToSignIn = (
    <Button
      render={<Link to="/login" aria-label={t("auth.backToSignIn")} />}
      variant="ghost"
      size="xs"
    >
      <IconArrow direction="left" aria-hidden="true" />
      {t("auth.backToSignIn")}
    </Button>
  )

  return (
    <>
      <h1 className="m-0 text-center text-3xl leading-tight font-medium">{t("auth.resetTitle")}</h1>
      {(view.kind === "countdown" || view.kind === "redirecting") && (
        <div className="flex flex-col gap-4">
          <p className="text-center">{t("auth.resetDone")}</p>
          <p className="text-center text-sm text-muted-foreground">
            {t("auth.resetRedirect", {
              seconds: view.kind === "countdown" ? view.remaining : 0,
            })}
          </p>
        </div>
      )}
      {view.kind === "invalidToken" && (
        <div className="flex flex-col gap-4">
          <Alert variant="warning">
            <AlertDescription>{t("auth.resetInvalid")}</AlertDescription>
          </Alert>
          <div>{backToSignIn}</div>
        </div>
      )}
      {view.kind === "editing" && (
        <AppForm form={form} className="auth-form gap-6">
          {view.failed ? (
            <Alert variant="destructive">
              <AlertDescription>{t("auth.resetFailed")}</AlertDescription>
            </Alert>
          ) : null}
          <form.AppField
            name="password"
            validators={{
              onDynamic: localizedStandardSchema(passwordFieldSchema, () =>
                t("auth.passwordTooShort", { min: MIN_PASSWORD_LENGTH }),
              ),
            }}
          >
            {(field) => (
              <field.PasswordField
                label={t("auth.newPassword")}
                autoComplete="new-password"
                enterKeyHint="done"
                minLength={MIN_PASSWORD_LENGTH}
                required
              />
            )}
          </form.AppField>
          <div className="flex items-center justify-between">
            {backToSignIn}
            <form.SubmitButton size="sm">{t("auth.resetPassword")}</form.SubmitButton>
          </div>
        </AppForm>
      )}
    </>
  )
}
