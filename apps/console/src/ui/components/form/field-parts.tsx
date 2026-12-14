import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field.tsx"

const normalizeErrors = (errors: readonly unknown[]) =>
  errors.map((error): { message?: string } | undefined => {
    if (typeof error === "string") return { message: error }
    if (typeof error === "object" && error !== null && "message" in error) {
      const message = Reflect.get(error, "message")
      return typeof message === "string" ? { message } : undefined
    }
    return undefined
  })

export function FieldShell({
  id,
  label,
  description,
  errors,
  invalid,
  children,
}: {
  readonly id: string
  readonly label?: string | undefined
  readonly description?: string | undefined
  readonly errors: readonly unknown[]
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
