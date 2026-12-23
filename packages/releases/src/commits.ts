import { Option } from "effect"

import {
  RELEASE_COMMIT_IGNORE_MARKER,
  RELEASE_COMMIT_LIMIT,
  type ReleaseCommitInput,
} from "./model.ts"

export const prepareReleaseCommits = (
  commits: readonly ReleaseCommitInput[],
): readonly ReleaseCommitInput[] => {
  const ordered = commits
    .filter(
      (commit) => !Option.exists(commit.message, (m) => m.includes(RELEASE_COMMIT_IGNORE_MARKER)),
    )
    .toSorted(
      (left, right) =>
        Option.getOrElse(right.committedAt, () => 0) - Option.getOrElse(left.committedAt, () => 0),
    )
  const seen = new Set<string>()
  const selected: ReleaseCommitInput[] = []
  for (const commit of ordered) {
    const identity = `${commit.repository}\u0000${commit.id}`
    if (seen.has(identity)) continue
    seen.add(identity)
    selected.push(commit)
    if (selected.length === RELEASE_COMMIT_LIMIT) break
  }
  return selected
}
