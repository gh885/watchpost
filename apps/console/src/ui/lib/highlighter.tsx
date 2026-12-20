import * as React from "react"
import type { HighlighterCore, LanguageInput, ThemeRegistrationAny } from "shiki/core"

const languages: Readonly<Record<string, LanguageInput>> = {
  bash: () => import("shiki/langs/shellscript.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
}

const aliases: Readonly<Record<string, string>> = {
  js: "javascript",
  md: "markdown",
  py: "python",
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  ts: "typescript",
  yml: "yaml",
  zsh: "bash",
}

const sentryDark: ThemeRegistrationAny = {
  name: "sentry-dark",
  type: "dark",
  colors: { "editor.foreground": "#E6E5E7" },
  tokenColors: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#B4B1B6" } },
    { scope: ["keyword.operator", "operator"], settings: { foreground: "#ABA8F8" } },
    { scope: ["keyword", "storage"], settings: { foreground: "#F6938C" } },
    {
      scope: ["entity.name.function", "support.function", "variable.function"],
      settings: { foreground: "#ABA8F8" },
    },
    { scope: ["string"], settings: { foreground: "#5ECE73" } },
    {
      scope: [
        "constant.numeric",
        "constant.language",
        "constant.character",
        "support.constant",
        "variable.other.property",
        "entity.other.attribute-name",
      ],
      settings: { foreground: "#ABA8F8" },
    },
  ],
}

const sentryLight: ThemeRegistrationAny = {
  name: "sentry-light",
  type: "light",
  colors: { "editor.foreground": "#24292F" },
  tokenColors: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#6E7781" } },
    { scope: ["keyword.operator", "operator"], settings: { foreground: "#8250DF" } },
    { scope: ["keyword", "storage"], settings: { foreground: "#CF222E" } },
    {
      scope: ["entity.name.function", "support.function", "variable.function"],
      settings: { foreground: "#8250DF" },
    },
    { scope: ["string"], settings: { foreground: "#116329" } },
    {
      scope: [
        "constant.numeric",
        "constant.language",
        "constant.character",
        "support.constant",
        "variable.other.property",
        "entity.other.attribute-name",
      ],
      settings: { foreground: "#8250DF" },
    },
  ],
}

const THEMES = {
  default: { light: "github-light", dark: "github-dark" },
  sentry: { light: "sentry-light", dark: "sentry-dark" },
} as const

export type HighlightTheme = keyof typeof THEMES

const MAX_CACHE_ENTRIES = 64
const highlightCache = new Map<string, readonly React.ReactNode[]>()

let highlighter: Promise<HighlighterCore> | undefined

function getHighlighter() {
  highlighter ??= Promise.all([import("shiki/core"), import("shiki/engine/javascript")]).then(
    ([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
      createHighlighterCore({
        themes: [
          import("shiki/themes/github-light.mjs"),
          import("shiki/themes/github-dark.mjs"),
          sentryLight,
          sentryDark,
        ],
        langs: [],
        engine: createJavaScriptRegexEngine({ forgiving: true }),
      }),
  )

  return highlighter
}

const toStyle = (htmlStyle: Record<string, string> | undefined): React.CSSProperties =>
  Object.fromEntries(
    Object.entries(htmlStyle ?? {}).map(([key, value]) => [
      key.startsWith("--")
        ? key
        : key.replace(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase()),
      value,
    ]),
  )

function getLanguage(language: string): string | null {
  const name = language.toLowerCase()

  if (name === "ansi" || Object.hasOwn(languages, name)) {
    return name
  }

  const alias = aliases[name]
  return alias !== undefined && Object.hasOwn(languages, alias) ? alias : null
}

export async function loadHighlighter(language: string, theme: HighlightTheme = "default") {
  const lang = getLanguage(language)

  if (lang === null) {
    return null
  }

  const shiki = await getHighlighter()
  const load = languages[lang]

  if (lang !== "ansi" && load !== undefined && !shiki.getLoadedLanguages().includes(lang)) {
    await shiki.loadLanguage(load)
  }

  const themeNames = THEMES[theme]

  return {
    highlight(code: string): readonly React.ReactNode[] {
      const cacheKey = `${lang}\0${theme}\0${code}`
      const cached = highlightCache.get(cacheKey)
      if (cached !== undefined) return cached

      const tokenize = (text: string) =>
        shiki.codeToTokens(text, {
          lang,
          themes: { light: themeNames.light, dark: themeNames.dark },
          defaultColor: false,
        }).tokens

      const tokens =
        lang === "ansi" ? code.split("\n").flatMap((line) => tokenize(line)) : tokenize(code)

      const lines = tokens.map((line) =>
        line.map((token, index) => (
          <span
            key={index}
            style={toStyle(token.htmlStyle)}
            className="text-(--shiki-light) dark:text-(--shiki-dark)"
          >
            {token.content}
          </span>
        )),
      )

      if (highlightCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = highlightCache.keys().next().value
        if (oldest !== undefined) highlightCache.delete(oldest)
      }
      highlightCache.set(cacheKey, lines)

      return lines
    },
  }
}
