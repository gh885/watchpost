import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react"

type Theme = "light" | "dark"
type ThemeState = { theme: Theme; setTheme: (theme: Theme) => void }

const ThemeContext = createContext<ThemeState | null>(null)
const STORAGE_KEY = "watchpost.theme"
const DEFAULT_THEME: Theme = "dark"
const THEME_SCRIPT =
  'try{var t=localStorage.getItem("watchpost.theme");document.documentElement.dataset.colorScheme=t==="light"||t==="dark"?t:"dark"}catch{document.documentElement.dataset.colorScheme="dark"}'
const themeListeners = new Set<() => void>()

const storedTheme = (): Theme => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === "light" || stored === "dark" ? stored : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

const readTheme = (): Theme => {
  const applied = document.documentElement.dataset.colorScheme
  return applied === "dark" || applied === "light" ? applied : storedTheme()
}

function subscribeTheme(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    document.documentElement.dataset.colorScheme = storedTheme()
    onChange()
  }
  window.addEventListener("storage", onStorage)
  themeListeners.add(onChange)
  return () => {
    window.removeEventListener("storage", onStorage)
    themeListeners.delete(onChange)
  }
}

function commitTheme(theme: Theme) {
  document.documentElement.dataset.colorScheme = theme
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {}
  for (const listener of themeListeners) listener()
}

export function ThemeScript() {
  return <script>{THEME_SCRIPT}</script>
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => DEFAULT_THEME)
  useEffect(() => {
    document.documentElement.dataset.colorScheme = theme
  }, [theme])
  const value = useMemo<ThemeState>(() => ({ theme, setTheme: commitTheme }), [theme])
  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error("useTheme 必须在 ThemeProvider 内使用")
  return value
}
