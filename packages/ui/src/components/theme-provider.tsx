import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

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

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => resolveTheme(storedTheme(STORAGE_KEY), darkQuery))

  useEffect(() => {
    applyTheme(resolveTheme(storedTheme(STORAGE_KEY), darkQuery))

    const media = window.matchMedia(darkQuery)
    const sync = () => {
      if (storedTheme(STORAGE_KEY) !== null) return
      const next = resolveTheme(null, darkQuery)
      setTheme(next)
      applyTheme(next)
    }

    media.addEventListener("change", sync)

    return () => {
      media.removeEventListener("change", sync)
    }
  }, [])

  const value = useMemo<ThemeState>(
    () => ({
      theme,
      setTheme: (next) => {
        setTheme(next)
        applyTheme(next)
        try {
          localStorage.setItem(STORAGE_KEY, next)
        } catch {}
      },
    }),
    [theme],
  )

  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const value = useContext(ThemeContext)

  if (!value) {
    throw new Error("useTheme 必须在 ThemeProvider 内使用")
  }

  return value
}
