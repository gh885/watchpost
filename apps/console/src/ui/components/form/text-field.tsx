import { Input } from "@/components/ui/input.tsx"

import { FieldShell, useTextFieldBinding } from "./field-parts.tsx"

export function TextField({
  label,
  description,
  fieldClassName,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "id" | "value" | "onBlur"> & {
  readonly label?: string
  readonly description?: string
  readonly fieldClassName?: string
}) {
  const { meta, inputProps } = useTextFieldBinding(onChange, description !== undefined)

  return (
    <FieldShell
      meta={meta}
      {...(label === undefined ? {} : { label })}
      {...(description === undefined ? {} : { description })}
      {...(fieldClassName === undefined ? {} : { className: fieldClassName })}
    >
      <Input {...inputProps} {...props} />
    </FieldShell>
  )
}
