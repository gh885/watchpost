import type { ReleaseCommit } from "@watchpost/contract"
import { Option } from "effect"
import validSemver from "semver/functions/valid"

export const semver = (version: string) => validSemver(version.trim()) !== null

export function firstLine(message: string | null, fallback: string): string {
  const title = message?.split("\n")[0]
  return title === undefined || title === "" ? fallback : title
}

export const commitTitle = (commit: ReleaseCommit) =>
  firstLine(Option.getOrNull(commit.message), commit.id)

export const commitBody = (commit: ReleaseCommit) =>
  (Option.getOrNull(commit.message) ?? "").split("\n").slice(1).join(" ").trim()

export const commitAuthor = (commit: ReleaseCommit) =>
  [Option.getOrNull(commit.author_name), Option.getOrNull(commit.author_email)]
    .filter((part): part is string => part !== null && part !== "")
    .join(" ")
