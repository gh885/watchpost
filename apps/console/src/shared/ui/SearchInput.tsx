import { IconSearch } from "@sentry/icons/search"

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group.tsx"

export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
}: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly placeholder: string
  readonly ariaLabel?: string
  readonly className?: string
}) {
  return (
    <InputGroup className={className}>
      <InputGroupAddon align="inline-start">
        <IconSearch aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        aria-label={ariaLabel ?? placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
        }}
      />
    </InputGroup>
  )
}
