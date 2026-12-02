const maxTitleLength = 200;

const condense = (text: string): string => text.replaceAll(/\s+/gu, " ").trim();

export const formatTitle = (parts: ReadonlyArray<string | undefined>): string | undefined => {
  const text = condense(parts.filter((part) => part !== undefined && part !== "").join(": "));
  if (text === "") return undefined;
  return text.length > maxTitleLength ? `${text.slice(0, maxTitleLength)}…` : text;
};
