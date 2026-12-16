import { IconInfo } from "@sentry/icons/info"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { BrandArtwork, BrandBackground, BrandCritter } from "#/auth/artwork.tsx"
import { API_BASE_URL } from "#/shared/lib/env.ts"

export function AuthLayout({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("app")
  const brand = t("brand")

  return (
    <main className="auth-page grid min-h-dvh overflow-hidden text-sm">
      <aside className="pointer-events-none relative hidden overflow-visible bg-fixed-dark-art-background md:block">
        <BrandBackground />
        <BrandArtwork />
      </aside>
      <div className="flex min-w-0 flex-col p-6 md:p-8">
        <header className="flex flex-none items-center">
          <span className="auth-page-brand inline-flex items-center gap-2 text-xs font-semibold uppercase">
            <span className="auth-page-brand-mark flex size-7 items-center justify-center text-xs tracking-normal">
              {brand.slice(0, 1).toUpperCase()}
            </span>
            <span>{brand}</span>
          </span>
        </header>
        <div className="auth-page-content flex flex-1 justify-center">
          <div className="relative flex w-full max-w-90 flex-col gap-6 self-start">
            {children}
            <BrandCritter />
          </div>
        </div>
        <footer className="auth-page-footer flex flex-none items-center gap-3 rounded-lg border px-4 py-3">
          <IconInfo aria-hidden="true" />
          <span>{t("auth.footer.text")}</span>
          <a
            href={`${API_BASE_URL}/docs`}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {t("auth.footer.link")}
          </a>
        </footer>
      </div>
    </main>
  )
}
