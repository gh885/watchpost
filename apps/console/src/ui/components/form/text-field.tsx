import { Input } from "@/components/ui/input.tsx"

import { FieldShell, useTextFieldBinding } from "./field-parts.tsx"

export function TextField({
  label,
  description,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "id" | "value" | "onBlur"> & {
  readonly label?: string | undefined
  readonly description?: string | undefined
}) {
  const { field, invalid, inputProps } = useTextFieldBinding(onChange)
  return (
    <FieldShell
      id={field.name}
      label={label}
      description={description}
      errors={field.state.meta.errors}
      invalid={invalid}
    >
      <Input {...inputProps} {...props} />
    </FieldShell>
  )
}
