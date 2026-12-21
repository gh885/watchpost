import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react"

export type ThemePreference = "system" | "light" | "dark"
export type ResolvedTheme = "light" | "dark"
type ThemeState = {
  readonly preference: ThemePreference
  readonly theme: ResolvedTheme
  readonly setTheme: (theme: ThemePreference) => void
}

const ThemeContext = createContext<ThemeState | null>(null)
const STORAGE_KEY = "watchpost.theme"
const DEFAULT_PREFERENCE: ThemePreference = "system"
const DARK_QUERY = "(prefers-color-scheme: dark)"
const themeListeners = new Set<() => void>()

const storedPreference = (): ThemePreference => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === "light" || stored === "dark" ? stored : DEFAULT_PREFERENCE
  } catch {
    return DEFAULT_PREFERENCE
  }
}

const systemTheme = (): ResolvedTheme =>
  window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"

const resolveTheme = (preference: ThemePreference): ResolvedTheme =>
  preference === "system" ? systemTheme() : preference

const applyThemeToDom = (preference: ThemePreference): ResolvedTheme => {
  const resolved = resolveTheme(preference)
  document.documentElement.dataset.colorScheme = resolved
  const meta = document.querySelector('meta[name="color-scheme"]')
  if (meta !== null) {
    // x18n-ignore
    meta.setAttribute("content", preference === "system" ? "dark light" : preference)
  }
  return resolved
}

const readSnapshot = (): `${ThemePreference}:${ResolvedTheme}` => {
  const preference = storedPreference()
  return `${preference}:${resolveTheme(preference)}`
}

function subscribeTheme(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    applyThemeToDom(storedPreference())
    onChange()
  }
  const mql = window.matchMedia(DARK_QUERY)
  const onMediaChange = () => {
    if (storedPreference() !== "system") return
    applyThemeToDom("system")
    onChange()
  }
  window.addEventListener("storage", onStorage)
  mql.addEventListener("change", onMediaChange)
  themeListeners.add(onChange)
  return () => {
    window.removeEventListener("storage", onStorage)
    mql.removeEventListener("change", onMediaChange)
    themeListeners.delete(onChange)
  }
}

function commitTheme(preference: ThemePreference) {
  try {
    if (preference === "system") localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, preference)
  } catch {}
  applyThemeToDom(preference)
  for (const listener of themeListeners) listener()
}

function parseSnapshot(snapshot: string): {
  readonly preference: ThemePreference
  readonly theme: ResolvedTheme
} {
  const [rawPreference, rawTheme] = snapshot.split(":")
  const preference: ThemePreference =
    rawPreference === "light" || rawPreference === "dark" ? rawPreference : DEFAULT_PREFERENCE
  const theme: ResolvedTheme = rawTheme === "light" ? "light" : "dark"
  return { preference, theme }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(subscribeTheme, readSnapshot)
  const { preference, theme } = parseSnapshot(snapshot)
  useEffect(() => {
    applyThemeToDom(preference)
  }, [preference, theme])
  const value = useMemo<ThemeState>(
    () => ({ preference, theme, setTheme: commitTheme }),
    [preference, theme],
  )
  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const value = useContext(ThemeContext)
  // x18n-ignore
  if (!value) throw new Error("useTheme 必须在 ThemeProvider 内使用")
  return value
}
