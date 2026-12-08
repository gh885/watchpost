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
  readonly size?: "default" | "sm" | undefined
  readonly className?: string | undefined
}) {
  const lines = useHighlightedCode(code, "json")
  return (
    <CodeBlock
      {...(size === undefined ? {} : { size })}
      {...(className === undefined ? {} : { className })}
    >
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
