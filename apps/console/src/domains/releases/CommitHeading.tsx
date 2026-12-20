import type { ReleaseCommit } from "@watchpost/contract"
import { Option } from "effect"

export const commitAuthor = (commit: ReleaseCommit) =>
  [Option.getOrNull(commit.author_name), Option.getOrNull(commit.author_email)]
    .filter((part): part is string => part !== null && part !== "")
    .join(" ")

export function CommitHeading({
  commit,
  showBody = false,
}: {
  readonly commit: ReleaseCommit
  readonly showBody?: boolean
}) {
  const message = Option.getOrNull(commit.message)
  const first = message?.split("\n")[0]
  const title = first === undefined || first === "" ? commit.id : first
  const body = showBody ? (message ?? "").split("\n").slice(1).join(" ").trim() : ""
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
