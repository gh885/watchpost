import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { EmailAuth } from "#/auth/email-auth.tsx"
import { AuthLayout } from "#/auth/layout.tsx"

export const Route = createFileRoute("/login")({
  component: LoginPage,
})

function LoginPage() {
  const { t } = useTranslation("app")
  const navigate = useNavigate()
  const { data: session, isPending } = authClient.useSession()

  useEffect(() => {
    if (!isPending && session !== null) void navigate({ to: "/issues", search: {} })
  }, [isPending, session, navigate])

  return (
    <AuthLayout>
      <h1 className="auth-page-title">{t("auth.title")}</h1>
      <EmailAuth />
    </AuthLayout>
  )
}
