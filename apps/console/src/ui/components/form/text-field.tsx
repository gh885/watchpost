import { Input } from "@/components/ui/input.tsx"

import { FieldShell, useTextFieldBinding } from "./field-parts.tsx"

export function TextField({
  label,
  description,
  fieldClassName,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "id" | "value" | "onBlur"> & {
  readonly label?: string | undefined
  readonly description?: string | undefined
  readonly fieldClassName?: string | undefined
}) {
  const { meta, inputProps } = useTextFieldBinding(onChange, description !== undefined)

  return (
    <FieldShell meta={meta} label={label} description={description} className={fieldClassName}>
      <Input {...inputProps} {...props} />
    </FieldShell>
  )
}
