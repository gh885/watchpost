import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block.tsx"
import { useHighlightedCode } from "@/hooks/use-highlighted-code.ts"

export function JsonCodeBlock({
  code,
  size,
  className,
}: {
  readonly code: string
  readonly size?: "default" | "sm"
  readonly className?: string
}) {
  const { t } = useTranslation("common")
  const lines = useHighlightedCode(code, "json")
  const lineKeys = useMemo(() => {
    const occurrences = new Map<string, number>()
    return code
      .replace(/\n$/u, "")
      .split("\n")
      .map((line) => {
        const occurrence = occurrences.get(line) ?? 0
        occurrences.set(line, occurrence + 1)
        return `${line}:${occurrence}`
      })
  }, [code])

  return (
    <CodeBlock
      {...(size === undefined ? {} : { size })}
      {...(className === undefined ? {} : { className })}
    >
      <CodeBlockActions>
        <CodeBlockCopyButton
          value={code}
          copyLabel={t("actions.copy")}
          copiedLabel={t("actions.copied")}
          failedLabel={t("actions.copyFailed")}
        />
      </CodeBlockActions>
      <CodeBlockContent wrap>
        {lines.map((line, index) => (
          <CodeBlockLine key={lineKeys[index]}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}
