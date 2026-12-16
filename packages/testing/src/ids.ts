export const hex32 = (index: number): string => index.toString(16).padStart(32, "0")

export const testUuid = (index: number): string =>
  `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`
