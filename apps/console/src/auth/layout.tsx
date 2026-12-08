import { IconInfo } from "@sentry/icons/info"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { BrandArtwork, BrandBackground, BrandCritter } from "#/auth/artwork.tsx"
import { API_BASE_URL } from "#/shared/lib/env.ts"

export function AuthLayout({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("app")
  const brand = t("brand")

  return (
    <main className="auth-page">
      <aside className="auth-page-art">
        <BrandBackground />
        <BrandArtwork />
      </aside>
      <div className="auth-page-main">
        <header className="auth-page-header">
          <span className="auth-page-brand">
            <span className="auth-page-brand-mark">{brand.slice(0, 1).toUpperCase()}</span>
            <span>{brand}</span>
          </span>
        </header>
        <div className="auth-page-content">
          <div className="auth-page-column">
            {children}
            <BrandCritter />
          </div>
        </div>
        <footer className="auth-page-footer">
          <IconInfo aria-hidden="true" />
          <span>{t("auth.footer.text")}</span>
          <a href={`${API_BASE_URL}/docs`} target="_blank" rel="noreferrer">
            {t("auth.footer.link")}
          </a>
        </footer>
      </div>
    </main>
  )
}
