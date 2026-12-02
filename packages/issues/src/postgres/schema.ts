import { EventTypeSchema, LevelSchema } from "@watchpost/interfaces";
import { Effect, Schema, SchemaGetter } from "effect";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Location } from "@watchpost/eventtypes";
import {
  IssueError,
  IssueSchema,
  IssueStatusSchema,
  LocationSchema,
  type Issue,
} from "../issue-store.ts";

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: text("project_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    location: jsonb("location").$type<Location>(),
    level: text("level"),
    status: text("status").notNull().default("unresolved"),
    count: integer("count").notNull().default(1),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("issues_project_fingerprint_idx").on(table.projectId, table.fingerprint),
    index("issues_project_last_seen_idx").on(table.projectId, table.lastSeen.desc()),
    index("issues_project_status_last_seen_idx").on(
      table.projectId,
      table.status,
      table.lastSeen.desc(),
    ),
  ],
);

const IssueRowSchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  projectId: Schema.String,
  fingerprint: Schema.String,
  type: EventTypeSchema,
  title: Schema.String,
  location: Schema.NullOr(LocationSchema),
  level: Schema.NullOr(LevelSchema),
  status: IssueStatusSchema,
  count: Schema.Int,
  firstSeen: Schema.Date,
  lastSeen: Schema.Date,
});

type IssueRow = typeof IssueRowSchema.Type;

const toSeconds = (date: Date): number => date.getTime() / 1000;

const IssueCodec = IssueRowSchema.pipe(
  Schema.decodeTo(IssueSchema, {
    decode: SchemaGetter.transform((row: IssueRow): Issue => ({
      id: row.id,
      project_id: row.projectId,
      fingerprint: row.fingerprint,
      type: row.type,
      title: row.title,
      location: row.location ?? undefined,
      level: row.level ?? undefined,
      status: row.status,
      count: row.count,
      first_seen: toSeconds(row.firstSeen),
      last_seen: toSeconds(row.lastSeen),
    })),
    encode: SchemaGetter.transform((issue: Issue): IssueRow => ({
      id: issue.id,
      projectId: issue.project_id,
      fingerprint: issue.fingerprint,
      type: issue.type,
      title: issue.title,
      location: issue.location ?? null,
      level: issue.level ?? null,
      status: issue.status,
      count: issue.count,
      firstSeen: new Date(issue.first_seen * 1000),
      lastSeen: new Date(issue.last_seen * 1000),
    })),
  }),
);

const decodeRow = Schema.decodeUnknownEffect(IssueCodec);

export const decodeIssue = (row: unknown): Effect.Effect<Issue, IssueError> =>
  decodeRow(row).pipe(Effect.mapError((cause) => new IssueError({ code: "Corrupt", cause })));
