import type { ReleaseCommit } from "@watchpost/contract"

import { commitBody, commitTitle } from "#/domains/releases/format.ts"

export function CommitHeading({
  commit,
  showBody = false,
}: {
  readonly commit: ReleaseCommit
  readonly showBody?: boolean
}) {
  const title = commitTitle(commit)
  const body = showBody ? commitBody(commit) : ""
  return (
    <>
      <span className="flex items-baseline gap-1.5">
        <code className="shrink-0 text-xs text-muted-foreground">{commit.id.slice(0, 7)}</code>
        <span className="min-w-0 truncate font-medium" title={title}>
          {title}
        </span>
      </span>
      {body === "" ? null : <p className="mt-1 truncate text-xs text-muted-foreground">{body}</p>}
    </>
  )
}
