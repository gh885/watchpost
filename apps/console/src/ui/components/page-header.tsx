import { Fragment, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export function PageHeader({
  leading,
  title,
  crumbs,
  actions,
}: {
  readonly leading?: ReactNode
  readonly title?: ReactNode
  readonly crumbs?: readonly string[]
  readonly actions?: ReactNode
}) {
  return (
    <header className="console-page-header sticky top-0 z-10 flex h-header min-w-0 flex-none items-center justify-between gap-4 border-b bg-card px-3 py-0">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {leading ??
          (crumbs !== undefined && crumbs.length > 0 ? (
            <Breadcrumb className="flex min-w-0 items-center">
              <BreadcrumbList className="flex-nowrap">
                {crumbs.map((crumb) => (
                  <Fragment key={crumb}>
                    <BreadcrumbItem className="min-w-0">
                      <span className="truncate">{crumb}</span>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                  </Fragment>
                ))}
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="normal-case">
                    <h1 className="truncate text-sm font-medium">{title}</h1>
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          ) : (
            <h1 className="truncate text-sm font-medium">{title}</h1>
          ))}
      </div>
      {actions === undefined ? null : (
        <div className="console-page-actions flex flex-none items-center gap-1.5">{actions}</div>
      )}
    </header>
  )
}

export function PlaceholderPage({ title }: { readonly title: string }) {
  const { t } = useTranslation("nav")
  return (
    <>
      <PageHeader title={title} />
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{t("preview.unavailable")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </>
  )
}
