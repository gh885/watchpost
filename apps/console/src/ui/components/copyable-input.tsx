import { IconCopy } from "@sentry/icons/copy"

import { InputGroup, InputGroupButton, InputGroupInput } from "@/components/ui/input-group.tsx"

export function CopyableInput({
  id,
  value,
  copyLabel,
  onCopy,
}: {
  readonly id?: string
  readonly value: string
  readonly copyLabel: string
  readonly onCopy: () => void
}) {
  return (
    <InputGroup>
      <InputGroupInput id={id} value={value} readOnly className="font-mono text-xs" />
      <InputGroupButton aria-label={copyLabel} onClick={onCopy}>
        <IconCopy aria-hidden="true" />
      </InputGroupButton>
    </InputGroup>
  )
}
