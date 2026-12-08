import { IconGlobe } from "@sentry/icons/globe"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import { Option } from "effect"

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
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
  const current = Option.getOrElse(
    normalizeLocale(Option.fromUndefinedOr(i18n.resolvedLanguage)),
    () => DEFAULT_LOCALE,
  )

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <IconGlobe aria-hidden="true" />
        {t("language.label")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={current}
          onValueChange={(value) => {
            setLocale(
              i18n,
              Option.getOrElse(normalizeLocale(Option.some(value)), () => DEFAULT_LOCALE),
            )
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
