import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
  useHighlightedCode,
} from "@watchpost/ui"

export function JsonCodeBlock({
  code,
  size,
  className,
}: {
  readonly code: string
  readonly size?: "default" | "sm"
  readonly className?: string
}) {
  const lines = useHighlightedCode(code, "json")
  return (
    <CodeBlock size={size} className={className}>
      <CodeBlockActions>
        <CodeBlockCopyButton value={code} />
      </CodeBlockActions>
      <CodeBlockContent wrap>
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}
