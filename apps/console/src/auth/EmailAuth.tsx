import { IconArrow } from "@sentry/icons/arrow"
import { IconGithub } from "@sentry/icons/github"
import { IconGoogle } from "@sentry/icons/google"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { SOCIAL_PROVIDER_VALUES, isEmail, type SocialProvider } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { authClient, sessionQueries } from "#/auth/client.ts"
import { usePublicConfig } from "#/shared/api/public-config.ts"
import {
  filteredStringSchema,
  localizedStandardSchema,
  trimmedFilteredStringSchema,
} from "#/shared/schema.ts"
import { AppForm, useAppForm } from "@/components/form/form.tsx"
import { Alert, AlertDescription } from "@/components/ui/alert.tsx"
import { Button } from "@/components/ui/button.tsx"
import { toast } from "@/components/ui/toast.tsx"

type EmailAuthView =
  | { readonly kind: "signIn"; readonly failure?: string }
  | { readonly kind: "recovery"; readonly failure?: string }
  | { readonly kind: "recoverySent"; readonly email: string }

const emailFieldSchema = trimmedFilteredStringSchema((value) =>
  isEmail(value) ? true : "emailInvalid",
)
const passwordFieldSchema = filteredStringSchema((value) =>
  value === "" ? "passwordRequired" : true,
)

export function EmailAuth() {
  const { t } = useTranslation("app")
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const providers = usePublicConfig().socialProviders
  const [view, setView] = useState<EmailAuthView>({ kind: "signIn" })
  const isRecovery = view.kind !== "signIn"
  const recoverySent = view.kind === "recoverySent"
  const failure = view.kind === "recoverySent" ? undefined : view.failure

  const clearFailure = () => {
    setView((current) =>
      current.kind !== "recoverySent" && current.failure !== undefined
        ? { kind: current.kind }
        : current,
    )
  }

  const form = useAppForm({
    defaultValues: { email: "", password: "" },
    onSubmit: async ({ value }) => {
      clearFailure()
      if (isRecovery) {
        const { error } = await authClient.requestPasswordReset({ email: value.email })
        setView(
          error
            ? { kind: "recovery", failure: t("auth.resetRequestFailed") }
            : { kind: "recoverySent", email: value.email },
        )
        return
      }
      const { error } = await authClient.signIn.email({
        email: value.email,
        password: value.password,
      })
      if (error) {
        setView({ kind: "signIn", failure: t("auth.invalidCredentials") })
        return
      }
      await queryClient.invalidateQueries({ queryKey: sessionQueries.current().queryKey })
      await navigate({ to: "/issues", search: {} })
    },
  })

  const providerLabel = (provider: SocialProvider): string =>
    provider === "google" ? t("auth.provider.google") : t("auth.provider.github")

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="grid auto-cols-fr grid-flow-col gap-1.5">
          {SOCIAL_PROVIDER_VALUES.map((provider) => {
            const label = providerLabel(provider)
            return (
              <Button
                key={provider}
                type="button"
                variant="outline"
                onClick={() => {
                  if (!providers.includes(provider)) {
                    toast.add({
                      title: t("auth.providerUnavailable", { provider: label }),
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
                {label}
              </Button>
            )
          })}
        </div>
        <div className="auth-divider text-center text-micro tracking-widest uppercase">
          {t("auth.or")}
        </div>
      </div>
      <AppForm form={form} className="auth-form flex flex-col gap-2">
        {failure !== undefined && (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
        {recoverySent ? (
          <Alert>
            <AlertDescription>{t("auth.recoverySent", { email: view.email })}</AlertDescription>
          </Alert>
        ) : (
          <form.AppField
            name="email"
            validators={{
              onDynamic: localizedStandardSchema(emailFieldSchema, () => t("auth.emailInvalid")),
            }}
          >
            {(field) => (
              <field.TextField
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint={isRecovery ? "done" : "next"}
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
              onDynamic: localizedStandardSchema(passwordFieldSchema, () =>
                t("auth.passwordRequired"),
              ),
            }}
          >
            {(field) => (
              <field.PasswordField
                autoComplete="current-password"
                enterKeyHint="done"
                placeholder={t("auth.password")}
                aria-label={t("auth.password")}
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
              setView({ kind: isRecovery ? "signIn" : "recovery" })
            }}
          >
            {isRecovery && <IconArrow direction="left" aria-hidden="true" />}
            {isRecovery ? t("auth.backToSignIn") : t("auth.forgotPassword")}
          </Button>
          {!recoverySent && (
            <form.SubmitButton size="sm" className="auth-submit">
              {isRecovery ? t("auth.resetPassword") : t("auth.submit")}
            </form.SubmitButton>
          )}
        </div>
      </AppForm>
    </>
  )
}
