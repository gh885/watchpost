import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"

import { authClient } from "#/auth/client.ts"
import { EmailAuth } from "#/auth/email-auth.tsx"

export const Route = createFileRoute("/login")({
  staticData: { layout: "auth" },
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
    <>
      <h1 className="m-0 text-center text-3xl leading-tight font-medium">{t("auth.title")}</h1>
      <EmailAuth />
    </>
  )
}
