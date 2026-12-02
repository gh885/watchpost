export const normalizePath = (
  path: string | undefined,
  projectRoot: string | undefined,
): string | undefined => {
  if (path === undefined) return undefined;

  const slashed = path.replaceAll("\\", "/").replace(/^file:\/\//u, "");
  const trimmed = projectRoot === undefined ? slashed : trimRoot(slashed, projectRoot);
  return trimmed === "" ? undefined : trimmed;
};

const trimRoot = (path: string, projectRoot: string): string => {
  const root = projectRoot.replaceAll("\\", "/").replace(/\/+$/u, "");
  if (root === "" || !path.startsWith(`${root}/`)) return path;

  return path.slice(root.length + 1);
};
