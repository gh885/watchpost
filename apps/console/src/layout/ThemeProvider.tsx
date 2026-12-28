import { Option } from "effect"
import {
  createContext,
  useContext,
  useLayoutEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react"

import { useStoredState } from "#/shared/storage.ts"

export type ThemePreference = "system" | "light" | "dark"
export type ResolvedTheme = Exclude<ThemePreference, "system">
type ThemeState = {
  readonly preference: ThemePreference
  readonly theme: ResolvedTheme
  readonly setTheme: (theme: ThemePreference) => void
}

const ThemeContext = createContext<ThemeState | null>(null)
const STORAGE_KEY = "watchpost.theme"
const DEFAULT_PREFERENCE: ThemePreference = "system"
const DARK_QUERY = "(prefers-color-scheme: dark)"

const parsePreference = (raw: Option.Option<string>): ThemePreference => {
  const stored = Option.getOrUndefined(raw)
  return stored === "light" || stored === "dark" ? stored : DEFAULT_PREFERENCE
}

const serializePreference = (preference: ThemePreference): string => preference

const getSystemTheme = (): ResolvedTheme =>
  window.matchMedia(DARK_QUERY).matches ? "dark" : "light"

const getServerTheme = (): ResolvedTheme => "light"

function subscribeSystemTheme(onChange: () => void) {
  const mql = window.matchMedia(DARK_QUERY)
  mql.addEventListener("change", onChange)
  return () => {
    mql.removeEventListener("change", onChange)
  }
}

const applyThemeToDom = (preference: ThemePreference, theme: ResolvedTheme): void => {
  document.documentElement.dataset.colorScheme = theme
  const meta = document.querySelector('meta[name="color-scheme"]')
  if (meta !== null) {
    // x18n-ignore
    meta.setAttribute("content", preference === "system" ? "dark light" : preference)
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setTheme] = useStoredState(
    STORAGE_KEY,
    parsePreference,
    serializePreference,
    DEFAULT_PREFERENCE,
  )
  const systemTheme = useSyncExternalStore(subscribeSystemTheme, getSystemTheme, getServerTheme)
  const theme: ResolvedTheme = preference === "system" ? systemTheme : preference
  useLayoutEffect(() => {
    applyThemeToDom(preference, theme)
  }, [preference, theme])
  const value: ThemeState = { preference, theme, setTheme }
  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const value = useContext(ThemeContext)
  // x18n-ignore
  if (!value) throw new Error("useTheme 必须在 ThemeProvider 内使用")
  return value
}
