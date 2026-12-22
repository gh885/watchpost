import { IconClose } from "@sentry/icons/close"
import { IconSearch } from "@sentry/icons/search"
import { cn } from "cn"
import * as React from "react"
import { useTranslation } from "react-i18next"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group.tsx"

import { SearchBrowsePanel } from "./browse-panel.tsx"
import type { SearchFilterKeySection, SearchToken } from "./query.ts"
import { SearchSuggestPanel } from "./suggest-panel.tsx"
import {
  firstTokenErrorMessage,
  SearchTokenEditor,
  type TokenErrorFormatter,
} from "./token-chip.tsx"
import { useSearchController } from "./use-search-controller.ts"

const NO_FILTER_KEY_SECTIONS: readonly SearchFilterKeySection[] = []

export function SearchBar({
  value,
  onChange,
  parseQuery,
  scopeKey,
  filterKeySections = NO_FILTER_KEY_SECTIONS,
  recentQueries,
  onSubmitQuery,
  formatTokenError,
  footer,
  placeholder,
  ariaLabel,
  id,
  className,
}: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly parseQuery: (query: string) => SearchToken[]
  readonly scopeKey?: string
  readonly filterKeySections?: readonly SearchFilterKeySection[]
  readonly recentQueries?: readonly string[] | undefined
  readonly onSubmitQuery?: ((query: string) => void) | undefined
  readonly formatTokenError?: TokenErrorFormatter | undefined
  readonly footer?: React.ReactNode | undefined
  readonly placeholder?: string | undefined
  readonly ariaLabel: string
  readonly id?: string
  readonly className?: string
}) {
  const { t } = useTranslation("common")
  const inputId = React.useId()
  const panelId = `${inputId}-panel`
  const controller = useSearchController({
    panelId,
    value,
    onChange,
    parseQuery,
    scopeKey,
    filterKeySections,
    recentQueries,
    onSubmitQuery,
    recentLabel: t("search.recentLabel"),
    recentTabLabel: t("search.recentTab"),
    allTabLabel: t("search.allTab"),
  })

  const firstInvalid = firstTokenErrorMessage(controller.tokens, formatTokenError)

  return (
    <div
      data-slot="search-bar"
      data-browse={controller.browsing || undefined}
      className={cn("relative min-w-0", className)}
    >
      <InputGroup
        onClick={(event) => {
          if (event.target === event.currentTarget) controller.focusInput()
        }}
      >
        <InputGroupAddon>
          <IconSearch aria-hidden="true" className="size-3.5 shrink-0" />
        </InputGroupAddon>
        {controller.browsing
          ? null
          : controller.tokens.map((token, index) => (
              <SearchTokenEditor
                key={controller.tokenKeys[index]}
                token={token}
                index={index}
                editing={controller.editingIndex === index}
                operatorOpen={controller.operatorIndex === index}
                draft={controller.draft}
                open={controller.open}
                panelId={panelId}
                clampedIndex={controller.clampedIndex}
                active={controller.active}
                formatTokenError={formatTokenError}
                onOperatorOpenChange={(target, next) => {
                  controller.dispatch(
                    next ? { type: "OPEN_OPERATOR", index: target } : { type: "CLOSE_OPERATOR" },
                  )
                }}
                onSetOperator={controller.handleSetOperator}
                onBeginEditValue={(target, initialValue) => {
                  controller.handleBeginEditToken(target, token.type, initialValue)
                }}
                onDraftChange={(next) => {
                  controller.dispatch({ type: "CHANGE_DRAFT", value: next })
                }}
                onEditKeyDown={controller.handleKeyDown}
                onEditCompositionEnd={controller.onCompositionEnd}
                onEditBlur={controller.handleEditBlur}
                onRemoveToken={controller.handleRemoveToken}
              />
            ))}
        <InputGroupInput
          ref={controller.inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={controller.panelOpen}
          aria-controls={controller.panelOpen ? panelId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={controller.activeDescendantId}
          autoComplete="off"
          placeholder={
            controller.browsing || controller.tokens.length > 0 ? undefined : placeholder
          }
          value={controller.editingIndex === null ? controller.draft : ""}
          className="min-w-32 flex-1"
          onChange={(event) => {
            controller.dispatch({ type: "CHANGE_DRAFT", value: event.target.value })
          }}
          onCompositionEnd={controller.onCompositionEnd}
          onKeyDown={controller.handleKeyDown}
          onClick={() => {
            controller.dispatch({ type: "CLICK_INPUT" })
          }}
          onFocus={() => {
            controller.dispatch({ type: "FOCUS_INPUT" })
          }}
          onBlur={controller.handleInputBlur}
        />
        {controller.tokens.length > 0 || controller.draft !== "" ? (
          <InputGroupButton
            size="icon-xs"
            aria-label={t("search.clearAll")}
            onMouseDown={(event) => {
              event.preventDefault()
            }}
            onClick={controller.handleClearAll}
          >
            <IconClose aria-hidden="true" />
          </InputGroupButton>
        ) : null}
      </InputGroup>
      {firstInvalid === undefined ? null : (
        <p
          role="alert"
          data-slot="search-bar-error"
          className="mt-1 text-xs leading-4 text-destructive"
        >
          {firstInvalid}
        </p>
      )}
      {controller.browsing ? (
        <SearchBrowsePanel
          panelId={panelId}
          ariaLabel={ariaLabel}
          tokens={controller.tokens}
          tokenKeys={controller.tokenKeys}
          tabs={controller.tabs}
          activeTab={controller.activeTab}
          browseItems={controller.browseItems}
          browseIndex={controller.browseIndex}
          detailKey={controller.detailKey}
          parseQuery={parseQuery}
          footer={footer}
          onPickPreviewToken={(key, negated) => {
            controller.dispatch({ type: "PICK_PREVIEW_TOKEN", key, negated })
            controller.focusInput()
          }}
          onSelectTab={(nextTab) => {
            controller.dispatch({ type: "SELECT_TAB", tab: nextTab })
            controller.focusInput()
          }}
          onFocusInput={controller.focusInput}
          onHoverItem={(index) => {
            controller.dispatch({ type: "HOVER_ITEM", index })
          }}
          onLeaveList={() => {
            controller.dispatch({ type: "LEAVE_LIST" })
          }}
          onSelectSuggestion={controller.handleSelectSuggestion}
        />
      ) : controller.open ? (
        <SearchSuggestPanel
          panelId={panelId}
          ariaLabel={ariaLabel}
          groups={controller.groups}
          draft={controller.draft}
          clampedIndex={controller.clampedIndex}
          asyncLoading={controller.asyncLoading}
          footer={footer}
          onHoverItem={(index) => {
            controller.dispatch({ type: "HOVER_ITEM", index })
          }}
          onSelectSuggestion={controller.handleSelectSuggestion}
        />
      ) : null}
    </div>
  )
}
