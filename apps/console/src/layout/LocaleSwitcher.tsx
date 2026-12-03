import type { TFunction } from "i18next"
import { LanguagesIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@watchpost/ui"

import {
  DEFAULT_LOCALE,
  normalizeLocale,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "#/shared/i18n/locale.ts"
import { setLocale } from "#/shared/i18n/i18n.ts"

function localeLabel(t: TFunction<"nav">, locale: AppLocale): string {
  switch (locale) {
    case "en-US":
      return t("language.en-US")
    default:
      return t("language.zh-Hans-CN")
  }
}

export function LocaleSwitcher() {
  const { t, i18n } = useTranslation("nav")
  const current = normalizeLocale(i18n.resolvedLanguage) ?? DEFAULT_LOCALE

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={t("language.label")} />}
      >
        <LanguagesIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end">
        <DropdownMenuRadioGroup
          value={current}
          onValueChange={(value) => setLocale(i18n, normalizeLocale(value) ?? DEFAULT_LOCALE)}
        >
          {SUPPORTED_LOCALES.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale}>
              {localeLabel(t, locale)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
