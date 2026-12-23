import { IconSettings } from "@sentry/icons/settings"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { signOutConsole } from "#/app/context.ts"
import { sessionQueries } from "#/auth/client.ts"
import { useTheme, type ThemePreference } from "@/components/theme-provider.tsx"
import { Avatar, AvatarFallback } from "@/components/ui/avatar.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { useSidebar } from "@/components/ui/sidebar.tsx"

import { LocaleSwitcher } from "./LocaleSwitcher.tsx"

export function AccountMenu() {
  const { t } = useTranslation("nav")
  const { preference, setTheme } = useTheme()
  const { isMobile } = useSidebar()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const email = useQuery(sessionQueries.current()).data?.user.email
  const themeOptions: readonly { readonly value: ThemePreference; readonly label: string }[] = [
    { value: "system", label: t("theme.system") },
    { value: "light", label: t("theme.light") },
    { value: "dark", label: t("theme.dark") },
  ]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="cursor-pointer rounded-md shadow-popup focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={t("actions.account")}
          />
        }
      >
        <Avatar shape="square">
          <AvatarFallback variant="user" className="text-base font-medium">
            {(email ?? "W").slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? "bottom" : "right"}
        align={isMobile ? "center" : "end"}
        className="min-w-50"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{email ?? t("actions.account")}</DropdownMenuLabel>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t("theme.label")}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={preference}
                onValueChange={(value: unknown) => {
                  if (value === "system" || value === "light" || value === "dark") setTheme(value)
                }}
              >
                {themeOptions.map((option) => (
                  <DropdownMenuRadioItem key={option.value} value={option.value}>
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <LocaleSwitcher />
        <DropdownMenuItem render={<Link to="/settings/organization/projects" />}>
          <IconSettings aria-hidden="true" />
          {t("sections.settings")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            void (async () => {
              await signOutConsole(queryClient)
              await navigate({ to: "/login", search: {} })
            })()
          }}
        >
          {t("actions.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
