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
const darkQuery = "(prefers-color-scheme: dark)"

function storedTheme(storageKey: string): Theme | null {
  try {
    const stored = localStorage.getItem(storageKey)
    return stored === "light" || stored === "dark" ? stored : null
  } catch {
    return null
  }
}

function resolveTheme(stored: Theme | null, query: string): Theme {
  return stored ?? (window.matchMedia(query).matches ? "dark" : "light")
}

export function ThemeScript() {
  const script = `document.documentElement.dataset.colorScheme=(${resolveTheme.toString()})((${storedTheme.toString()})(${JSON.stringify(STORAGE_KEY)}),${JSON.stringify(darkQuery)})`
  return <script dangerouslySetInnerHTML={{ __html: script }} />
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.colorScheme = theme
}

function readTheme(): Theme {
  const applied = document.documentElement.dataset.colorScheme
  return applied === "dark" || applied === "light"
    ? applied
    : resolveTheme(storedTheme(STORAGE_KEY), darkQuery)
}

const serverTheme = (): Theme => "light"

const themeListeners = new Set<() => void>()

function subscribeTheme(onChange: () => void) {
  themeListeners.add(onChange)

  const media = window.matchMedia(darkQuery)
  const sync = () => {
    if (storedTheme(STORAGE_KEY) !== null) return
    applyTheme(resolveTheme(null, darkQuery))
    onChange()
  }

  media.addEventListener("change", sync)

  return () => {
    themeListeners.delete(onChange)
    media.removeEventListener("change", sync)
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
