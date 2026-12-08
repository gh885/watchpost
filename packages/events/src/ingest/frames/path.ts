import { Option } from "effect"

export const normalizePath = (
  path: Option.Option<string>,
  projectRoot: Option.Option<string>,
): Option.Option<string> =>
  Option.flatMap(path, (value) => {
    const slashed = value.replaceAll("\\", "/").replace(/^file:\/\//u, "")
    const trimmed = Option.match(projectRoot, {
      onNone: () => slashed,
      onSome: (root) => trimRoot(slashed, root),
    })
    return trimmed === "" ? Option.none() : Option.some(trimmed)
  })

const trimRoot = (path: string, projectRoot: string): string => {
  const root = projectRoot.replaceAll("\\", "/").replace(/\/+$/u, "")
  if (root === "" || !path.startsWith(`${root}/`)) return path

  return path.slice(root.length + 1)
}
