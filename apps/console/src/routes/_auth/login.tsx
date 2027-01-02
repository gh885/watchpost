import { createFileRoute, redirect } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { sessionQueries } from "#/auth/client.ts"
import { EmailAuth } from "#/auth/EmailAuth.tsx"
import { pageHead } from "#/shared/router/route.ts"

export const Route = createFileRoute("/_auth/login")({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.query(sessionQueries.current())
    if (session !== null) throw redirect({ to: "/issues", search: {} })
  },
  head: pageHead("app:auth.title"),
  component: LoginPage,
})

function LoginPage() {
  const { t } = useTranslation("app")

  return (
    <>
      <h1 className="m-0 text-center text-3xl leading-tight font-medium">{t("auth.title")}</h1>
      <EmailAuth />
    </>
  )
}
