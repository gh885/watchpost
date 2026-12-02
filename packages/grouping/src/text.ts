const collapse = (text: string): string =>
  text
    .split(/\s+/u)
    .filter((part) => part !== "")
    .join(" ");

const clamp = (text: string, limit: number): string =>
  text.length > limit ? text.slice(0, limit) : text;

export const clean = (text: string, limit: number): string => clamp(collapse(text), limit);
