import { IconClose } from "@sentry/icons/close"
import type * as React from "react"

import { Button } from "@/components/ui/button.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover.tsx"

import type { SearchSuggestion, SearchToken } from "./query.ts"

export interface SearchBarLabels {
  clearAll: string
  loading?: string
  editKey?: (token: SearchToken) => string
  editValue?: (token: SearchToken) => string
  equals?: string
  doesNotEqual?: string
  removeToken: (token: SearchToken) => string
  recentTab?: string
  allTab?: string
  noFilterSelected?: string
  filterDetailsHint?: string
  description?: string
  tokenError?: (token: SearchToken) => string
}

function tokenErrorMessage(token: SearchToken, labels: SearchBarLabels): string | undefined {
  if (token.invalid === undefined) return undefined
  return labels.tokenError?.(token) ?? token.invalid.reason
}

export function firstTokenErrorMessage(
  tokens: readonly SearchToken[],
  labels: SearchBarLabels,
): string | undefined {
  for (const token of tokens) {
    const message = tokenErrorMessage(token, labels)
    if (message !== undefined) return message
  }
  return undefined
}

function TokenRemoveButton({
  label,
  onRemove,
}: {
  readonly label: string
  readonly onRemove: () => void
}) {
  return (
    <button
      type="button"
      data-slot="search-bar-token-remove"
      aria-label={label}
      className="inline-flex h-5.5 flex-none cursor-pointer items-center justify-center rounded-r-2xs border-0 bg-transparent pr-1.5 pl-1 text-inherit hover:bg-hover"
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      onClick={onRemove}
    >
      <IconClose aria-hidden="true" className="size-2.5" />
    </button>
  )
}

function TokenChip({
  tokenType,
  invalid,
  errorMessage,
  children,
}: {
  readonly tokenType: SearchToken["type"]
  readonly invalid: boolean
  readonly errorMessage?: string
  readonly children: React.ReactNode
}) {
  return (
    <span
      data-slot="search-bar-token"
      data-type={tokenType}
      data-invalid={invalid || undefined}
      aria-invalid={invalid || undefined}
      title={errorMessage}
      className="inline-flex h-6 max-w-full min-w-0 items-center gap-0 rounded-sm border border-surface-raised bg-transparent p-0 text-body leading-4 whitespace-nowrap text-muted-foreground"
    >
      {children}
    </span>
  )
}

function FilterTokenKey({
  token,
  operatorOpen,
  labels,
  onOperatorOpenChange,
  onSetOperator,
}: {
  readonly token: Extract<SearchToken, { readonly type: "filter" }>
  readonly operatorOpen: boolean
  readonly labels: SearchBarLabels
  readonly onOperatorOpenChange: (open: boolean) => void
  readonly onSetOperator: (negated: boolean) => void
}) {
  return (
    <Popover open={operatorOpen} onOpenChange={onOperatorOpenChange}>
      <PopoverTrigger
        data-slot="search-bar-token-key"
        render={
          <button
            type="button"
            aria-label={labels.editKey?.(token) ?? token.key}
            className="h-5.5 cursor-pointer overflow-hidden rounded-l-2xs border-0 bg-transparent pr-0.5 pl-1 text-body leading-4 text-ellipsis text-foreground hover:bg-hover"
          />
        }
      >
        {token.negated ? "!" : ""}
        {token.key}:{token.operator ?? ""}
      </PopoverTrigger>
      <PopoverContent data-slot="search-bar-operator" align="start">
        <Button
          variant="ghost"
          aria-pressed={!token.negated}
          onClick={() => {
            onSetOperator(false)
          }}
        >
          {labels.equals ?? "="}
        </Button>
        <Button
          variant="ghost"
          aria-pressed={token.negated}
          onClick={() => {
            onSetOperator(true)
          }}
        >
          {labels.doesNotEqual ?? "≠"}
        </Button>
      </PopoverContent>
    </Popover>
  )
}

function FilterTokenValue({
  token,
  editing,
  draft,
  open,
  panelId,
  clampedIndex,
  active,
  labels,
  onBeginEditValue,
  onDraftChange,
  onEditKeyDown,
  onEditCompositionEnd,
  onEditBlur,
}: {
  readonly token: Extract<SearchToken, { readonly type: "filter" }>
  readonly editing: boolean
  readonly draft: string
  readonly open: boolean
  readonly panelId: string
  readonly clampedIndex: number
  readonly active?: SearchSuggestion
  readonly labels: SearchBarLabels
  readonly onBeginEditValue: (value: string) => void
  readonly onDraftChange: (value: string) => void
  readonly onEditKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  readonly onEditCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => void
  readonly onEditBlur: () => void
}) {
  if (editing) {
    return (
      <input
        data-slot="search-bar-token-input"
        role="combobox"
        aria-label={labels.editValue?.(token)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && active ? `${panelId}-option-${clampedIndex}` : undefined}
        value={draft}
        size={Math.max(3, draft.length + 1)}
        className="h-5.5 max-w-full min-w-9 overflow-hidden border-0 bg-transparent px-0.5 text-body leading-4 text-ellipsis text-accent-foreground outline-1 outline-ring"
        onFocus={(event) => {
          event.currentTarget.select()
        }}
        onChange={(event) => {
          onDraftChange(event.target.value)
        }}
        onCompositionEnd={onEditCompositionEnd}
        onKeyDown={onEditKeyDown}
        onBlur={onEditBlur}
      />
    )
  }
  return (
    <button
      type="button"
      data-slot="search-bar-token-value"
      aria-label={labels.editValue?.(token)}
      className="h-5.5 cursor-pointer overflow-hidden border-0 bg-transparent px-0.5 text-body leading-4 text-ellipsis text-accent-foreground hover:bg-hover"
      onClick={() => {
        onBeginEditValue(token.value)
      }}
    >
      {token.value}
    </button>
  )
}

export function SearchTokenEditor({
  token,
  index,
  editing,
  operatorOpen,
  draft,
  open,
  panelId,
  clampedIndex,
  active,
  labels,
  onOperatorOpenChange,
  onSetOperator,
  onBeginEditValue,
  onDraftChange,
  onEditKeyDown,
  onEditCompositionEnd,
  onEditBlur,
  onRemoveToken,
}: {
  readonly token: SearchToken
  readonly index: number
  readonly editing: boolean
  readonly operatorOpen: boolean
  readonly draft: string
  readonly open: boolean
  readonly panelId: string
  readonly clampedIndex: number
  readonly active?: SearchSuggestion
  readonly labels: SearchBarLabels
  readonly onOperatorOpenChange: (index: number, open: boolean) => void
  readonly onSetOperator: (index: number, negated: boolean) => void
  readonly onBeginEditValue: (index: number, value: string) => void
  readonly onDraftChange: (value: string) => void
  readonly onEditKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  readonly onEditCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => void
  readonly onEditBlur: () => void
  readonly onRemoveToken: (index: number) => void
}) {
  const errorMessage = tokenErrorMessage(token, labels)
  const invalid = errorMessage !== undefined
  const errorProp = errorMessage === undefined ? {} : { errorMessage }

  if (token.type === "raw") {
    return (
      <TokenChip tokenType="raw" invalid={invalid} {...errorProp}>
        <span
          data-slot="search-bar-token-value"
          className="h-5.5 overflow-hidden px-1.5 text-body leading-4 text-ellipsis"
        >
          {token.value}
        </span>
        <TokenRemoveButton
          label={labels.removeToken(token)}
          onRemove={() => {
            onRemoveToken(index)
          }}
        />
      </TokenChip>
    )
  }

  if (token.type === "filter") {
    return (
      <TokenChip tokenType="filter" invalid={invalid} {...errorProp}>
        <FilterTokenKey
          token={token}
          operatorOpen={operatorOpen}
          labels={labels}
          onOperatorOpenChange={(next) => {
            onOperatorOpenChange(index, next)
          }}
          onSetOperator={(negated) => {
            onSetOperator(index, negated)
          }}
        />
        <FilterTokenValue
          token={token}
          editing={editing}
          draft={draft}
          open={open}
          panelId={panelId}
          clampedIndex={clampedIndex}
          {...(active === undefined ? {} : { active })}
          labels={labels}
          onBeginEditValue={(next) => {
            onBeginEditValue(index, next)
          }}
          onDraftChange={onDraftChange}
          onEditKeyDown={onEditKeyDown}
          onEditCompositionEnd={onEditCompositionEnd}
          onEditBlur={onEditBlur}
        />
        <TokenRemoveButton
          label={labels.removeToken(token)}
          onRemove={() => {
            onRemoveToken(index)
          }}
        />
      </TokenChip>
    )
  }

  return (
    <TokenChip tokenType="text" invalid={invalid} {...errorProp}>
      <button
        type="button"
        data-slot="search-bar-token-value"
        className="h-5.5 cursor-pointer overflow-hidden border-0 bg-transparent px-0.5 text-body leading-4 text-ellipsis text-foreground hover:bg-hover"
        onClick={() => {
          onBeginEditValue(index, token.value)
        }}
      >
        {token.value}
      </button>
      <TokenRemoveButton
        label={labels.removeToken(token)}
        onRemove={() => {
          onRemoveToken(index)
        }}
      />
    </TokenChip>
  )
}
