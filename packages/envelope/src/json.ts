import { Option, Schema } from "effect";

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const decodeObject = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);

export const decodeUtf8 = (bytes: Uint8Array): string | undefined => {
  try {
    return decoder.decode(bytes);
  } catch {
    return undefined;
  }
};

export const parseJsonObject = (line: string): Record<string, unknown> | undefined =>
  Option.getOrUndefined(decodeObject(line));
