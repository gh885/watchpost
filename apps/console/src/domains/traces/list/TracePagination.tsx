import { IconChevron } from "@sentry/icons/chevron"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button.tsx"
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination.tsx"

export function TracePagination({
  offset,
  itemCount,
  hasNext,
  busy = false,
  onOffsetChange,
}: {
  readonly offset: number
  readonly itemCount: number
  readonly hasNext: boolean
  readonly busy?: boolean
  readonly onOffsetChange: (offset: number) => void
}) {
  const { t } = useTranslation("traces")
  const limit = 50
  const start = itemCount === 0 ? 0 : offset + 1
  const end = offset + itemCount
  return (
    <div className="mt-1 flex flex-wrap items-center justify-between gap-4 text-xs text-muted-foreground">
      <span>{t("pagination.showing", { start, end })}</span>
      <Pagination className="mx-0 w-auto justify-end">
        <PaginationContent>
          <PaginationItem>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("pagination.previous")}
              disabled={offset <= 0 || busy}
              onClick={() => {
                onOffsetChange(Math.max(0, offset - limit))
              }}
            >
              <IconChevron aria-hidden="true" direction="left" />
            </Button>
          </PaginationItem>
          <PaginationItem>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("pagination.next")}
              disabled={!hasNext || busy}
              onClick={() => {
                onOffsetChange(offset + limit)
              }}
            >
              <IconChevron aria-hidden="true" direction="right" />
            </Button>
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  )
}
