import type { Location } from "@watchpost/eventtypes";
import type { Db } from "@watchpost/postgres";
import { EventTypeSchema, LevelSchema } from "@watchpost/interfaces";
import { Context, type Effect, Schema } from "effect";

export const IssueStatusSchema = Schema.Literals(["unresolved", "resolved", "ignored"]);

export type IssueStatus = typeof IssueStatusSchema.Type;

export const LocationSchema: Schema.Codec<Location> = Schema.Struct({
  filename: Schema.optional(Schema.String),
  function: Schema.optional(Schema.String),
  lineno: Schema.optional(Schema.Int),
});

export const IssueSchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  project_id: Schema.String,
  fingerprint: Schema.String,
  type: EventTypeSchema,
  title: Schema.String,
  location: Schema.optional(LocationSchema),
  level: Schema.optional(LevelSchema),
  status: IssueStatusSchema,
  count: Schema.Int,
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
});

export type Issue = typeof IssueSchema.Type;

const IssueErrorCodeSchema = Schema.Literals(["Unavailable", "Corrupt", "NotFound"]);

export class IssueError extends Schema.TaggedError<IssueError, { readonly brand: unique symbol }>()(
  "IssueError",
  {
    code: IssueErrorCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export type RecordInput = {
  readonly projectId: string;
  readonly type: typeof EventTypeSchema.Type;
  readonly fingerprint: string;
  readonly title: string;
  readonly location: Location | undefined;
  readonly level: typeof LevelSchema.Type | undefined;
  readonly timestamp: number;
};

export type ListOptions = {
  readonly status?: IssueStatus | undefined;
  readonly limit: number;
};

/** @effect-expect-leaking Db */
export class IssueStore extends Context.Service<
  IssueStore,
  {
    readonly record: (input: RecordInput) => Effect.Effect<string, IssueError, Db>;
    readonly list: (
      projectId: string,
      options: ListOptions,
    ) => Effect.Effect<ReadonlyArray<Issue>, IssueError, Db>;
    readonly setStatus: (
      projectId: string,
      issueId: string,
      status: IssueStatus,
    ) => Effect.Effect<Issue, IssueError, Db>;
  }
>()("watchpost/issues/IssueStore") {}
