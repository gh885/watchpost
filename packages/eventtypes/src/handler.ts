import type { Event } from "@watchpost/interfaces";

export type Location = {
  readonly filename?: string;
  readonly function?: string;
  readonly lineno?: number;
};

export type Descriptor = {
  readonly title: string;
  readonly location?: Location;
};

export type EventTypeHandler = {
  readonly describe: (event: Event) => Descriptor | undefined;
};
