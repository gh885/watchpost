import { IconArrow } from "@sentry/icons/arrow"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useMachine } from "@xstate/react"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { resetPasswordMachine } from "#/auth/reset-password.machine.ts"
import { Alert, AlertDescription, Button, submitFormWithFocus, useAppForm } from "@/index.ts"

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
  const hasToken = token !== ""

  const [snapshot, send] = useMachine(
    resetPasswordMachine.provide({
      actions: {
        onRedirect: () => {
          void navigate({ to: "/login" })
        },
      },
    }),
    { input: { hasToken } },
  )

  useEffect(() => {
    send({ type: "TOKEN_CHANGED", hasToken })
  }, [hasToken, send])

  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      send({ type: "SUBMIT_START" })
      const result = await authClient.resetPassword({
        newPassword: value.password,
        token,
      })
      if (result.error) {
        send({ type: result.error.status === 400 ? "INVALID_TOKEN" : "FAILED" })
        return
      }
      send({ type: "SUCCEEDED" })
    },
  })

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

  const done = snapshot.matches("countdown") || snapshot.matches("redirecting")
  const invalid = snapshot.matches("invalidToken")

  return (
    <>
      <h1 className="m-0 text-center text-3xl leading-tight font-medium">{t("auth.resetTitle")}</h1>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="text-center">{t("auth.resetDone")}</p>
          <p className="text-center text-sm text-muted-foreground">
            {t("auth.resetRedirect", { seconds: snapshot.context.remaining })}
          </p>
        </div>
      ) : invalid ? (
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
            submitFormWithFocus(event, () => form.handleSubmit())
          }}
        >
          {snapshot.context.failed ? (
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
                enterKeyHint="done"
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
