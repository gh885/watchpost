import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

type Theme = "light" | "dark"

type ThemeState = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeState | null>(null)

const darkQuery = "(prefers-color-scheme: dark)"

function systemTheme(): Theme {
  return window.matchMedia(darkQuery).matches ? "dark" : "light"
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [system, setSystem] = useState<Theme>(systemTheme)
  const [override, setOverride] = useState<Theme | null>(null)
  const theme = override ?? system

  useEffect(() => {
    const media = window.matchMedia(darkQuery)
    const sync = () => setSystem(media.matches ? "dark" : "light")

    media.addEventListener("change", sync)

    return () => media.removeEventListener("change", sync)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.colorScheme = theme
  }, [theme])

  const value = useMemo(() => ({ theme, setTheme: setOverride }), [theme])

  return <ThemeContext value={value}>{children}</ThemeContext>
}

export function useTheme() {
  const value = useContext(ThemeContext)

  if (!value) {
    throw new Error("useTheme 必须在 ThemeProvider 内使用")
  }

  return value
}
