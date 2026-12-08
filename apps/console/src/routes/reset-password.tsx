import { IconArrow } from "@sentry/icons/arrow"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertDescription, Button, useAppForm } from "@watchpost/ui"

import { authClient } from "#/auth/client.ts"

const REDIRECT_SECONDS = 3
const MIN_PASSWORD_LENGTH = 8

export const Route = createFileRoute("/reset-password")({
  staticData: { layout: "auth" },
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const { t } = useTranslation("app")
  const navigate = useNavigate()
  const { token } = Route.useSearch()
  const [failure, setFailure] = useState<"invalid" | "error" | undefined>(undefined)
  const [done, setDone] = useState(false)
  const [remaining, setRemaining] = useState(REDIRECT_SECONDS)

  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      const result = await authClient.resetPassword({
        newPassword: value.password,
        token,
      })
      if (result.error) {
        setFailure(result.error.status === 400 ? "invalid" : "error")
        return
      }
      setDone(true)
    },
  })

  useEffect(() => {
    if (!done) return () => {}
    if (remaining === 0) {
      void navigate({ to: "/login" })
      return () => {}
    }
    const timer = globalThis.setTimeout(() => {
      setRemaining((seconds) => seconds - 1)
    }, 1000)
    return () => {
      globalThis.clearTimeout(timer)
    }
  }, [done, remaining, navigate])

  const backToSignIn = (
    <Button
      render={<a href="/login" aria-label={t("auth.backToSignIn")} />}
      variant="ghost"
      size="xs"
    >
      <IconArrow direction="left" aria-hidden="true" />
      {t("auth.backToSignIn")}
    </Button>
  )

  return (
    <>
      <h1 className="auth-page-title">{t("auth.resetTitle")}</h1>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="text-center">{t("auth.resetDone")}</p>
          <p className="text-center text-sm text-muted-foreground">
            {t("auth.resetRedirect", { seconds: remaining })}
          </p>
        </div>
      ) : token === "" || failure === "invalid" ? (
        <div className="flex flex-col gap-4">
          <Alert variant="warning">
            <AlertDescription>{t("auth.resetInvalid")}</AlertDescription>
          </Alert>
          <div>{backToSignIn}</div>
        </div>
      ) : (
        <form
          className="auth-form gap-6"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void form.handleSubmit()
          }}
        >
          {failure === "error" ? (
            <Alert variant="destructive">
              <AlertDescription>{t("auth.resetFailed")}</AlertDescription>
            </Alert>
          ) : null}
          <form.AppField
            name="password"
            validators={{
              onSubmit: ({ value }) =>
                value.length < MIN_PASSWORD_LENGTH ? t("auth.passwordTooShort") : undefined,
            }}
          >
            {(field) => (
              <field.PasswordField
                label={t("auth.newPassword")}
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                showLabel={t("auth.showPassword")}
                hideLabel={t("auth.hidePassword")}
                required
              />
            )}
          </form.AppField>
          <div className="flex items-center justify-between">
            {backToSignIn}
            <form.AppForm>
              <form.SubmitButton size="sm">{t("auth.resetPassword")}</form.SubmitButton>
            </form.AppForm>
          </div>
        </form>
      )}
    </>
  )
}
