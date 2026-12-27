import { IconClose } from "@sentry/icons/close"
import { IconSearch } from "@sentry/icons/search"
import { cn } from "cn"
import * as React from "react"
import { useTranslation } from "react-i18next"

import { Combobox, ComboboxChipsInput, ComboboxContent } from "@/components/ui/combobox.tsx"
import { InputGroup, InputGroupAddon, InputGroupButton } from "@/components/ui/input-group.tsx"

import { SearchBrowsePanel } from "./browse-panel.tsx"
import {
  searchSuggestionKey,
  searchSuggestionLabel,
  type SearchFilterKeySection,
  type SearchSuggestion,
  type SearchToken,
  type SuggestionGroup,
} from "./query.ts"
import { SearchSuggestPanel } from "./suggest-panel.tsx"
import {
  firstTokenErrorMessage,
  SearchTokenEditor,
  type TokenErrorFormatter,
} from "./token-chip.tsx"
import { useSearchController } from "./use-search-controller.ts"

const NO_FILTER_KEY_SECTIONS: readonly SearchFilterKeySection[] = []
const NO_SUGGESTIONS: readonly SuggestionGroup[] = []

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
  const panelId = React.useId()
  const barRef = React.useRef<HTMLDivElement>(null)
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
  const items = controller.browsing ? NO_SUGGESTIONS : controller.groups

  return (
    <div
      ref={barRef}
      data-slot="search-bar"
      data-browse={controller.browsing || undefined}
      className={cn("relative min-w-0", className)}
    >
      <Combobox<SearchSuggestion, false, SearchSuggestion>
        items={items}
        filteredItems={items}
        value={null}
        onValueChange={(next) => {
          if (next !== null) controller.handleSelectSuggestion(next)
        }}
        inputValue={controller.draft}
        onInputValueChange={(next, details) => {
          if (details.reason === "input-change") {
            controller.dispatch({ type: "CHANGE_DRAFT", value: next })
          }
        }}
        open={controller.panelOpen}
        onOpenChange={(next, details) => {
          if (!next && details.reason === "escape-key") {
            const wasEditing = controller.editingIndex !== null
            controller.dispatch({ type: "ESCAPE" })
            if (wasEditing) {
              requestAnimationFrame(() => {
                controller.focusInput()
              })
            }
          }
        }}
        autoHighlight
        itemToStringLabel={searchSuggestionLabel}
        itemToStringValue={searchSuggestionKey}
        isItemEqualToValue={(first, second) =>
          searchSuggestionKey(first) === searchSuggestionKey(second)
        }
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
                  onEditBlur={controller.handleEditBlur}
                  onRemoveToken={controller.handleRemoveToken}
                />
              ))}
          {controller.editingIndex === null ? (
            <ComboboxChipsInput
              ref={controller.inputRef}
              id={id}
              type="text"
              data-slot="input-group-control"
              aria-label={ariaLabel}
              autoComplete="off"
              placeholder={
                controller.browsing || controller.tokens.length > 0 ? undefined : placeholder
              }
              onFocus={() => {
                controller.dispatch({ type: "FOCUS_INPUT" })
              }}
              onClick={() => {
                controller.dispatch({ type: "CLICK_INPUT" })
              }}
              onBlur={controller.handleInputBlur}
              onKeyDown={controller.handleKeyDown}
            />
          ) : null}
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
        {controller.panelOpen ? (
          <ComboboxContent
            data-slot="search-bar-panel"
            data-browse={controller.browsing ? "" : undefined}
            anchor={controller.browsing ? barRef : undefined}
            side="bottom"
            align="start"
            sideOffset={2}
          >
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
            ) : (
              <SearchSuggestPanel
                ariaLabel={ariaLabel}
                groups={controller.groups}
                draft={controller.draft}
                asyncLoading={controller.asyncLoading}
                footer={footer}
              />
            )}
          </ComboboxContent>
        ) : null}
      </Combobox>
      {firstInvalid === undefined ? null : (
        <p
          role="alert"
          data-slot="search-bar-error"
          className="mt-1 text-xs leading-4 text-destructive"
        >
          {firstInvalid}
        </p>
      )}
    </div>
  )
}
