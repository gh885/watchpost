import { useId, type ChangeEvent, type ChangeEventHandler, type ReactNode } from "react"

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field.tsx"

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

export interface FieldMetaState {
  readonly inputId: string
  readonly invalid: boolean
  readonly errors: ({ message?: string } | undefined)[]
  readonly descriptionId: string | undefined
  readonly errorId: string | undefined
  readonly describedBy: string | undefined
}

export function useFieldMeta<T>(hasDescription = false) {
  const field = useFieldContext<T>()
  const uid = useId()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const errors = normalizeErrors(field.state.meta.errors)
  const hasError = errors.some((error) => error?.message !== undefined)
  const inputId = `${uid}-input`
  const descriptionId = hasDescription ? `${uid}-description` : undefined
  const errorId = invalid && hasError ? `${uid}-error` : undefined
  const describedByValue = [descriptionId, errorId].filter((value) => value !== undefined).join(" ")

  return {
    field,
    meta: {
      inputId,
      invalid,
      errors,
      descriptionId,
      errorId,
      describedBy: describedByValue === "" ? undefined : describedByValue,
    } satisfies FieldMetaState,
  }
}

export function useTextFieldBinding(
  onChange?: ChangeEventHandler<HTMLInputElement>,
  hasDescription = false,
) {
  const { field, meta } = useFieldMeta<string>(hasDescription)

  return {
    field,
    meta,
    inputProps: {
      id: meta.inputId,
      name: field.name,
      value: field.state.value,
      "aria-invalid": meta.invalid,
      "aria-describedby": meta.describedBy,
      onBlur: field.handleBlur,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        field.handleChange(event.target.value)
        onChange?.(event)
      },
    },
  }
}

export function FieldShell({
  meta,
  bindLabel = true,
  label,
  description,
  orientation = "vertical",
  className,
  children,
}: {
  readonly meta: FieldMetaState
  readonly bindLabel?: boolean
  readonly label?: string
  readonly description?: string
  readonly orientation?: "vertical" | "horizontal"
  readonly className?: string
  readonly children: ReactNode
}) {
  const heading =
    label === undefined ? null : bindLabel ? (
      <FieldLabel htmlFor={meta.inputId}>{label}</FieldLabel>
    ) : (
      <FieldTitle>{label}</FieldTitle>
    )
  const helper =
    description === undefined ? null : (
      <FieldDescription id={meta.descriptionId}>{description}</FieldDescription>
    )
  const errorNode = meta.invalid ? <FieldError id={meta.errorId} errors={meta.errors} /> : null

  if (orientation === "horizontal") {
    return (
      <Field orientation="horizontal" data-invalid={meta.invalid} className={className}>
        <FieldContent>
          {heading}
          {helper}
          {errorNode}
        </FieldContent>
        {children}
      </Field>
    )
  }

  return (
    <Field data-invalid={meta.invalid} className={className}>
      {heading}
      {children}
      {helper}
      {errorNode}
    </Field>
  )
}

export function FieldControl({
  label,
  description,
  orientation,
  className,
  children,
}: {
  readonly label?: string
  readonly description?: string
  readonly orientation?: "vertical" | "horizontal"
  readonly className?: string
  readonly children:
    | ReactNode
    | ((meta: { readonly invalid: boolean; readonly describedBy?: string }) => ReactNode)
}) {
  const { meta } = useFieldMeta<unknown>(description !== undefined)

  return (
    <FieldShell
      meta={meta}
      bindLabel={false}
      {...(label === undefined ? {} : { label })}
      {...(description === undefined ? {} : { description })}
      {...(orientation === undefined ? {} : { orientation })}
      {...(className === undefined ? {} : { className })}
    >
      {typeof children === "function"
        ? children({
            invalid: meta.invalid,
            ...(meta.describedBy === undefined ? {} : { describedBy: meta.describedBy }),
          })
        : children}
    </FieldShell>
  )
}
