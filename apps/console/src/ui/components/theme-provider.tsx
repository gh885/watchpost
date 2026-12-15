import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react"

type Theme = "light" | "dark"

type ThemeState = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeState | null>(null)

const STORAGE_KEY = "watchpost.theme"
const DEFAULT_THEME: Theme = "dark"

function storedTheme(storageKey: string): Theme | null {
  try {
    const stored = localStorage.getItem(storageKey)
    return stored === "light" || stored === "dark" ? stored : null
  } catch {
    return null
  }
}

function resolveTheme(stored: Theme | null): Theme {
  return stored ?? DEFAULT_THEME
}

const THEME_SCRIPT =
  'try{var t=localStorage.getItem("watchpost.theme");document.documentElement.dataset.colorScheme=t==="light"||t==="dark"?t:"dark"}catch{document.documentElement.dataset.colorScheme="dark"}'

export function ThemeScript() {
  return <script>{THEME_SCRIPT}</script>
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.colorScheme = theme
}

function readTheme(): Theme {
  const applied = document.documentElement.dataset.colorScheme
  return applied === "dark" || applied === "light"
    ? applied
    : resolveTheme(storedTheme(STORAGE_KEY))
}

const serverTheme = (): Theme => DEFAULT_THEME

const themeListeners = new Set<() => void>()

function subscribeTheme(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    applyTheme(resolveTheme(storedTheme(STORAGE_KEY)))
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
  applyTheme(theme)
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {}
  for (const listener of themeListeners) listener()
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const value = useMemo<ThemeState>(() => ({ theme, setTheme: commitTheme }), [theme])

  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const value = useContext(ThemeContext)

  if (!value) {
    throw new Error("useTheme 必须在 ThemeProvider 内使用")
  }

  return value
}
