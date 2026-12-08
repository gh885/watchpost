import preview from "../../../../.storybook/preview.tsx"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "./code-block.tsx"

const meta = preview.meta({
  component: CodeBlock,
})

export const Default = meta.story({
  render: () => (
    <CodeBlock className="w-full max-w-md">
      <CodeBlockHeader>
        <CodeBlockTitle>event.json</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={'{\n  "event_id": "abc"\n}'} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent>{`{
  "event_id": "abc",
  "level": "error"
}`}</CodeBlockContent>
    </CodeBlock>
  ),
})

export default meta
