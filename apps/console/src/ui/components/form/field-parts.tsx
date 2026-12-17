import { useId, type ChangeEvent, type ChangeEventHandler, type ReactNode } from "react"

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field.tsx"

import { useFieldContext } from "./contexts.ts"

const normalizeErrors = (errors: readonly unknown[]) =>
  errors.map((error): { message?: string } | undefined => {
    if (typeof error === "string") return { message: error }
    if (typeof error === "object" && error !== null && "message" in error) {
      const message = Reflect.get(error, "message")
      return typeof message === "string" ? { message } : undefined
    }
    return undefined
  })

export function useTextFieldBinding(
  onChange?: ChangeEventHandler<HTMLInputElement>,
  hasDescription = false,
) {
  const field = useFieldContext<string>()
  const uid = useId()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const normalizedErrors = normalizeErrors(field.state.meta.errors)
  const hasError = normalizedErrors.some((error) => error?.message !== undefined)
  const descriptionId = hasDescription ? `${uid}-description` : undefined
  const errorId = invalid && hasError ? `${uid}-error` : undefined
  const describedBy = [descriptionId, errorId].filter((value) => value !== undefined).join(" ")

  return {
    field,
    invalid,
    normalizedErrors,
    descriptionId,
    errorId,
    inputProps: {
      id: field.name,
      name: field.name,
      value: field.state.value,
      "aria-invalid": invalid,
      "aria-describedby": describedBy === "" ? undefined : describedBy,
      onBlur: field.handleBlur,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        field.handleChange(event.target.value)
        onChange?.(event)
      },
    },
  }
}

export function FieldShell({
  id,
  label,
  description,
  descriptionId,
  errors,
  errorId,
  invalid,
  children,
}: {
  readonly id: string
  readonly label?: string | undefined
  readonly description?: string | undefined
  readonly descriptionId?: string | undefined
  readonly errors: ({ message?: string } | undefined)[]
  readonly errorId?: string | undefined
  readonly invalid: boolean
  readonly children: ReactNode
}) {
  return (
    <Field data-invalid={invalid}>
      {label === undefined ? null : <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      {children}
      {description === undefined ? null : (
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      )}
      <FieldError id={errorId} errors={errors} />
    </Field>
  )
}
