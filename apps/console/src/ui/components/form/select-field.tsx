import type { ReactNode } from "react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx"

import { FieldShell, useFieldMeta } from "./field-parts.tsx"

export interface SelectFieldOption {
  readonly value: string
  readonly label: ReactNode
}

export function SelectField({
  label,
  description,
  placeholder,
  options,
  renderValue,
  size = "default",
  disabled,
  fieldClassName,
  triggerClassName,
  onValueChange,
}: {
  readonly label?: string
  readonly description?: string
  readonly placeholder?: string
  readonly options: readonly SelectFieldOption[]
  readonly renderValue?: (option: SelectFieldOption | undefined) => ReactNode
  readonly size?: "sm" | "default" | "lg"
  readonly disabled?: boolean
  readonly fieldClassName?: string
  readonly triggerClassName?: string
  readonly onValueChange?: (value: string) => void
}) {
  const { field, meta } = useFieldMeta<string>(description !== undefined)
  const selected = options.find((option) => option.value === field.state.value)

  return (
    <FieldShell
      meta={meta}
      {...(label === undefined ? {} : { label })}
      {...(description === undefined ? {} : { description })}
      {...(fieldClassName === undefined ? {} : { className: fieldClassName })}
    >
      <Select
        value={field.state.value}
        disabled={disabled}
        onValueChange={(next) => {
          if (typeof next !== "string") return
          field.handleChange(next)
          onValueChange?.(next)
        }}
        onOpenChange={(open) => {
          if (!open) field.handleBlur()
        }}
      >
        <SelectTrigger
          id={meta.inputId}
          size={size}
          aria-invalid={meta.invalid}
          aria-describedby={meta.describedBy}
          className={triggerClassName ?? "w-full"}
        >
          {renderValue ? (
            renderValue(selected)
          ) : (
            <SelectValue placeholder={placeholder}>{selected?.label}</SelectValue>
          )}
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldShell>
  )
}
