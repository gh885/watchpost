import { Field, FieldDescription, FieldError, FieldLabel } from "../ui/field.tsx"

const normalizeErrors = (errors: ReadonlyArray<unknown>) =>
  errors.map((error) =>
    typeof error === "object" && error !== null && "message" in error
      ? (error as { message?: string })
      : { message: typeof error === "string" ? error : undefined },
  )

export function FieldShell({
  id,
  label,
  description,
  errors,
  invalid,
  children,
}: {
  readonly id: string
  readonly label?: string
  readonly description?: string
  readonly errors: ReadonlyArray<unknown>
  readonly invalid: boolean
  readonly children: React.ReactNode
}) {
  return (
    <Field data-invalid={invalid}>
      {label === undefined ? null : <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      {children}
      {description === undefined ? null : <FieldDescription>{description}</FieldDescription>}
      <FieldError errors={normalizeErrors(errors)} />
    </Field>
  )
}
