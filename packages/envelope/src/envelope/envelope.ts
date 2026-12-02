export type EnvelopeHeader = {
  event_id?: string;
  sent_at?: string;
  dsn?: string;
  sdk?: unknown;
  trace?: unknown;
};

export type ItemHeader = {
  type: string;
  length?: number;
  content_type?: string;
  filename?: string;
};

export type EnvelopeItem = {
  header: ItemHeader;
  payload: Uint8Array;
};

export type Envelope = {
  header: EnvelopeHeader;
  items: EnvelopeItem[];
};
