import type * as React from "react"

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

export function useTextFieldBinding(onChange?: React.ChangeEventHandler<HTMLInputElement>) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  return {
    field,
    invalid,
    inputProps: {
      id: field.name,
      name: field.name,
      value: field.state.value,
      "aria-invalid": invalid,
      onBlur: field.handleBlur,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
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
