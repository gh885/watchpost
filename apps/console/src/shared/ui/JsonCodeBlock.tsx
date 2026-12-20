import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { occurrenceKeys } from "#/shared/lib/array.ts"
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
  const lineKeys = useMemo(
    () => occurrenceKeys(code.replace(/\n$/u, "").split("\n"), (line) => line),
    [code],
  )

  return (
    <CodeBlock size={size} className={className}>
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
