import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { EmailAuth } from "#/auth/email-auth.tsx"

export const Route = createFileRoute("/login")({
  staticData: { layout: "auth" },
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
