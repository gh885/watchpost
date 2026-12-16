import { IconArrow } from "@sentry/icons/arrow"
import { IconGithub } from "@sentry/icons/github"
import { IconGoogle } from "@sentry/icons/google"
import { useNavigate } from "@tanstack/react-router"
import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "@watchpost/identity"
import { useMachine } from "@xstate/react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { emailAuthMachine } from "#/auth/email-auth.machine.ts"
import { useSocialProviders } from "#/shared/api/public-config.ts"
import { Alert, AlertDescription, Button, toast, useAppForm } from "@/index.ts"

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+$/u

export function EmailAuth() {
  const { t } = useTranslation("app")
  const navigate = useNavigate()
  const providers = useSocialProviders()
  const [snapshot, send] = useMachine(emailAuthMachine)
  const isRecovery = snapshot.matches("recovery")
  const recoverySent = snapshot.matches({ recovery: "sent" })
  const { failure, recoveryEmail } = snapshot.context
  const clearFailure = () => {
    if (failure !== undefined) send({ type: "CLEAR_FAILURE" })
  }

  const form = useAppForm({
    defaultValues: { email: "", password: "" },
    onSubmit: async ({ value }) => {
      send({ type: "CLEAR_FAILURE" })
      if (isRecovery) {
        const { error } = await authClient.requestPasswordReset({ email: value.email })
        send(
          error
            ? { type: "FAIL", message: t("auth.resetRequestFailed") }
            : { type: "RECOVERY_SENT", email: value.email },
        )
        return
      }
      const { error } = await authClient.signIn.email({
        email: value.email,
        password: value.password,
      })
      if (error) send({ type: "FAIL", message: t("auth.invalidCredentials") })
      else await navigate({ to: "/issues", search: {} })
    },
  })

  const providerLabels: Record<SocialProvider, string> = {
    google: t("auth.provider.google"),
    github: t("auth.provider.github"),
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
                if (!providers.includes(provider)) {
                  toast.add({
                    title: t("auth.providerUnavailable", { provider: providerLabels[provider] }),
                    type: "error",
                  })
                  return
                }
                void authClient.signIn.social({
                  provider,
                  callbackURL: `${globalThis.location.origin}/issues`,
                })
              }}
            >
              {provider === "google" ? (
                <IconGoogle aria-hidden="true" />
              ) : (
                <IconGithub aria-hidden="true" />
              )}
              {providerLabels[provider]}
            </Button>
          ))}
        </div>
        <div className="auth-divider text-center text-micro tracking-widest uppercase">
          {t("auth.or")}
        </div>
      </div>
      <form
        className="auth-form flex flex-col gap-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          void form.handleSubmit()
        }}
      >
        {failure !== undefined && (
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
                placeholder={isRecovery ? t("auth.recoveryEmailHint") : t("auth.email")}
                aria-label={t("auth.email")}
                required
                onChange={clearFailure}
              />
            )}
          </form.AppField>
        )}
        {!isRecovery && (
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
                onChange={clearFailure}
              />
            )}
          </form.AppField>
        )}
        <div className="auth-form-actions flex items-center justify-between pt-2">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              send({ type: isRecovery ? "SWITCH_TO_SIGN_IN" : "SWITCH_TO_RECOVERY" })
            }}
          >
            {isRecovery && <IconArrow direction="left" aria-hidden="true" />}
            {isRecovery ? t("auth.backToSignIn") : t("auth.forgotPassword")}
          </Button>
          {!recoverySent && (
            <form.Subscribe
              selector={(state) =>
                isRecovery
                  ? state.values.email !== ""
                  : state.values.email !== "" && state.values.password !== ""
              }
            >
              {(visible) =>
                visible ? (
                  <form.AppForm>
                    <form.SubmitButton size="sm" className="auth-submit">
                      {isRecovery ? t("auth.resetPassword") : t("auth.submit")}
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
