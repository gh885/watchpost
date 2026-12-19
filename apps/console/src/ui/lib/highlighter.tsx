import * as React from "react"
import type { GrammarState, HighlighterCore, LanguageInput } from "shiki/core"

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

const MAX_CACHE_ENTRIES = 64
const highlightCache = new Map<
  string,
  { readonly lines: readonly React.ReactNode[]; readonly state: GrammarState | undefined }
>()

let highlighter: Promise<HighlighterCore> | undefined

function getHighlighter() {
  highlighter ??= Promise.all([import("shiki/core"), import("shiki/engine/javascript")]).then(
    ([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
      createHighlighterCore({
        themes: [import("shiki/themes/github-light.mjs"), import("shiki/themes/github-dark.mjs")],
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

export async function loadHighlighter(language: string) {
  const lang = getLanguage(language)

  if (lang === null) {
    return null
  }

  const shiki = await getHighlighter()
  const load = languages[lang]

  if (lang !== "ansi" && load !== undefined && !shiki.getLoadedLanguages().includes(lang)) {
    await shiki.loadLanguage(load)
  }

  return {
    highlight(code: string, state?: GrammarState) {
      const cacheKey = state === undefined ? `${lang}\0${code}` : undefined
      if (cacheKey !== undefined) {
        const cached = highlightCache.get(cacheKey)
        if (cached !== undefined) return cached
      }

      const tokenize = (text: string) =>
        shiki.codeToTokens(text, {
          lang,
          themes: { light: "github-light", dark: "github-dark" },
          defaultColor: false,
          ...(state === undefined ? {} : { grammarState: state }),
        }).tokens

      const tokens =
        lang === "ansi" ? code.split("\n").flatMap((line) => tokenize(line)) : tokenize(code)

      const result = {
        lines: tokens.map((line) =>
          line.map((token, index) => (
            <span
              key={index}
              style={toStyle(token.htmlStyle)}
              className="text-(--shiki-light) dark:text-(--shiki-dark)"
            >
              {token.content}
            </span>
          )),
        ),
        state: shiki.getLastGrammarState(tokens),
      }

      if (cacheKey !== undefined) {
        if (highlightCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = highlightCache.keys().next().value
          if (oldest !== undefined) highlightCache.delete(oldest)
        }
        highlightCache.set(cacheKey, result)
      }

      return result
    },
  }
}
