import { IconGlobe } from "@sentry/icons/globe"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { setLocale } from "#/shared/i18n/i18n.ts"
import {
  DEFAULT_LOCALE,
  normalizeLocale,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "#/shared/i18n/locale.ts"
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu.tsx"

function localeLabel(t: TFunction<"nav">, locale: AppLocale): string {
  switch (locale) {
    case "en-US":
      return t("language.en-US")
    case "zh-Hans-CN":
      return t("language.zh-Hans-CN")
    default:
      return new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale
  }
}

export function LocaleSwitcher() {
  const { t, i18n } = useTranslation("nav")
  const current = normalizeLocale(i18n.resolvedLanguage) ?? DEFAULT_LOCALE

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <IconGlobe aria-hidden="true" />
        {t("language.label")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={current}
          onValueChange={(value: string) => {
            setLocale(i18n, normalizeLocale(value) ?? DEFAULT_LOCALE)
          }}
        >
          {SUPPORTED_LOCALES.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale}>
              {localeLabel(t, locale)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
