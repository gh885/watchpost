import type { IssueTag } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/format.ts"
import { Progress } from "@/components/ui/progress.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

const shareOf = (count: number, total: number) => (total === 0 ? 0 : (count / total) * 100)

export function TagOverviewGrid({
  tags,
  onSelectTag,
}: {
  readonly tags: readonly IssueTag[]
  readonly onSelectTag: (tagKey: string) => void
}) {
  const { t } = useTranslation("issues")
  return (
    <div className="grid grid-cols-2 gap-2">
      {tags.map((tag) => (
        <button
          key={tag.key}
          type="button"
          className="flex cursor-pointer flex-col gap-1 rounded-md border bg-background px-3 py-2 text-start hover:border-border-strong"
          onClick={() => {
            onSelectTag(tag.key)
          }}
        >
          <span className="font-medium text-foreground">{tag.key}</span>
          <span className="flex flex-col gap-1">
            {tag.values.slice(0, 3).map((value) => {
              const share = shareOf(value.count, tag.total)
              return (
                <span
                  key={value.value}
                  className="console-issue-detail-tag-card-row grid items-center gap-x-1.5 gap-y-1"
                >
                  <span className="truncate text-foreground">{value.value}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("detail.tags.percent", { value: Math.round(share) })}
                  </span>
                  <span className="console-issue-detail-tags-progress col-span-full block">
                    <Progress value={share} />
                  </span>
                </span>
              )
            })}
          </span>
        </button>
      ))}
    </div>
  )
}

export function TagValuesTable({ tag }: { readonly tag: IssueTag | undefined }) {
  const { t, i18n } = useTranslation("issues")
  const values = tag?.values ?? []
  const total = tag?.total ?? 0
  return (
    <Table data-density="compact">
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t("detail.tags.value")}</TableHead>
          <TableHead scope="col">{t("detail.tags.lastSeen")}</TableHead>
          <TableHead scope="col" className="text-right">
            {t("detail.tags.count")}
          </TableHead>
          <TableHead scope="col">{t("detail.tags.share")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {values.map((value) => {
          const share = shareOf(value.count, total)
          return (
            <TableRow key={value.value}>
              <TableCell className="max-w-xs truncate" title={value.value}>
                {value.value}
              </TableCell>
              <TableCell>{formatTime(value.last_seen, i18n.language)}</TableCell>
              <TableCell className="text-right tabular-nums">{value.count}</TableCell>
              <TableCell>
                <div className="flex items-center gap-1.5">
                  <span className="tabular-nums">
                    {t("detail.tags.percent", { value: Math.round(share) })}
                  </span>
                  <span className="console-issue-detail-tags-progress block w-15 shrink-0">
                    <Progress value={share} />
                  </span>
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
