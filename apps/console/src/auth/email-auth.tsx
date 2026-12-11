import { IconArrow } from "@sentry/icons/arrow"
import { IconGithub } from "@sentry/icons/github"
import { IconGoogle } from "@sentry/icons/google"
import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "@watchpost/identity/provider"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertDescription, Button, toast, useAppForm } from "@/index.ts"

import { authClient } from "#/auth/client.ts"
import { useSocialProviders } from "#/shared/api/public-config.ts"

type Mode = "signIn" | "recovery"

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+$/u

export function EmailAuth() {
  const { t } = useTranslation("app")
  const navigate = useNavigate()
  const providers = useSocialProviders()
  const [mode, setMode] = useState<Mode>("signIn")
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [recoveryEmail, setRecoveryEmail] = useState("")
  const [recoverySent, setRecoverySent] = useState(false)

  const form = useAppForm({
    defaultValues: { email: "", password: "" },
    onSubmit: async ({ value }) => {
      setFailure(undefined)
      if (mode === "recovery") {
        const result = await authClient.requestPasswordReset({ email: value.email })
        if (result.error) {
          setFailure(t("auth.resetRequestFailed"))
          return
        }
        setRecoveryEmail(value.email)
        setRecoverySent(true)
        return
      }
      const result = await authClient.signIn.email({
        email: value.email,
        password: value.password,
      })
      if (result.error) {
        setFailure(t("auth.invalidCredentials"))
        return
      }
      await navigate({ to: "/issues", search: {} })
    },
  })

  const providerLabel = (provider: SocialProvider) =>
    provider === "google" ? t("auth.provider.google") : t("auth.provider.github")

  const signInWithProvider = (provider: SocialProvider) => {
    if (!providers.includes(provider)) {
      toast.add({
        title: t("auth.providerUnavailable", { provider: providerLabel(provider) }),
        type: "error",
      })
      return
    }
    void authClient.signIn.social({
      provider,
      callbackURL: `${globalThis.location.origin}/issues`,
    })
  }

  const switchMode = (next: Mode) => {
    setFailure(undefined)
    setRecoverySent(false)
    setMode(next)
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="grid auto-cols-fr grid-flow-col gap-1.5">
          {SOCIAL_PROVIDER_VALUES.map((provider) => (
            <Button
              key={provider}
              type="button"
              variant="outline"
              onClick={() => {
                signInWithProvider(provider)
              }}
            >
              {provider === "google" ? (
                <IconGoogle aria-hidden="true" />
              ) : (
                <IconGithub aria-hidden="true" />
              )}
              {providerLabel(provider)}
            </Button>
          ))}
        </div>
        <div className="auth-divider">{t("auth.or")}</div>
      </div>
      <form
        className="auth-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          void form.handleSubmit()
        }}
      >
        {failure === undefined ? null : (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
        {recoverySent ? (
          <Alert>
            <AlertDescription>{t("auth.recoverySent", { email: recoveryEmail })}</AlertDescription>
          </Alert>
        ) : (
          <form.AppField
            name="email"
            validators={{
              onSubmit: ({ value }) =>
                EMAIL_PATTERN.test(value.trim()) ? undefined : t("auth.emailInvalid"),
            }}
          >
            {(field) => (
              <field.TextField
                type="email"
                autoComplete="email"
                placeholder={mode === "recovery" ? t("auth.recoveryEmailHint") : t("auth.email")}
                aria-label={t("auth.email")}
                required
                onChange={() => {
                  if (failure !== undefined) setFailure(undefined)
                }}
              />
            )}
          </form.AppField>
        )}
        {mode === "recovery" || recoverySent ? null : (
          <form.AppField
            name="password"
            validators={{
              onSubmit: ({ value }) => (value === "" ? t("auth.passwordRequired") : undefined),
            }}
          >
            {(field) => (
              <field.PasswordField
                autoComplete="current-password"
                placeholder={t("auth.password")}
                aria-label={t("auth.password")}
                showLabel={t("auth.showPassword")}
                hideLabel={t("auth.hidePassword")}
                required
                onChange={() => {
                  if (failure !== undefined) setFailure(undefined)
                }}
              />
            )}
          </form.AppField>
        )}
        <div className="auth-form-actions">
          {mode === "recovery" ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                switchMode("signIn")
              }}
            >
              <IconArrow direction="left" aria-hidden="true" />
              {t("auth.backToSignIn")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                switchMode("recovery")
              }}
            >
              {t("auth.forgotPassword")}
            </Button>
          )}
          {recoverySent ? null : (
            <form.Subscribe
              selector={(state) =>
                mode === "recovery"
                  ? state.values.email !== ""
                  : state.values.email !== "" && state.values.password !== ""
              }
            >
              {(visible) =>
                visible ? (
                  <form.AppForm>
                    <form.SubmitButton size="sm" className="auth-submit">
                      {mode === "recovery" ? t("auth.resetPassword") : t("auth.submit")}
                    </form.SubmitButton>
                  </form.AppForm>
                ) : null
              }
            </form.Subscribe>
          )}
        </div>
      </form>
    </>
  )
}
