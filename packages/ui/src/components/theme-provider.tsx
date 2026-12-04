import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

type Theme = "light" | "dark"

type ThemeState = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeState | null>(null)

const STORAGE_KEY = "watchpost.theme"
const darkQuery = "(prefers-color-scheme: dark)"

function systemTheme(): Theme {
  return window.matchMedia(darkQuery).matches ? "dark" : "light"
}

function storedTheme(): Theme | null {
  const stored = globalThis.localStorage?.getItem(STORAGE_KEY)

  return stored === "light" || stored === "dark" ? stored : null
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.colorScheme = theme
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light")

  useEffect(() => {
    const resolved = storedTheme() ?? systemTheme()

    setTheme(resolved)
    applyTheme(resolved)

    const media = window.matchMedia(darkQuery)
    const sync = () => {
      if (storedTheme() !== null) return
      const next = systemTheme()
      setTheme(next)
      applyTheme(next)
    }

    media.addEventListener("change", sync)

    return () => media.removeEventListener("change", sync)
  }, [])

  const value = useMemo<ThemeState>(
    () => ({
      theme,
      setTheme: (next) => {
        localStorage.setItem(STORAGE_KEY, next)
        setTheme(next)
        applyTheme(next)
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
