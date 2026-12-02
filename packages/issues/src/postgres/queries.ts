import { and, desc, eq, sql } from "drizzle-orm";
import type * as PostgresDrizzle from "drizzle-orm/postgres/effect";
import { Effect } from "effect";
import {
  IssueError,
  type Issue,
  type IssueStatus,
  type ListOptions,
  type RecordInput,
} from "../issue-store.ts";
import { decodeIssue, issues } from "./schema.ts";

type Database = Effect.Success<ReturnType<typeof PostgresDrizzle.makeWithDefaults>>;

const toUnavailable = (cause: unknown): IssueError =>
  new IssueError({ code: "Unavailable", cause });

const toSeconds = (timestamp: number): Date => new Date(timestamp * 1000);

export const recordIssue = (db: Database, input: RecordInput): Effect.Effect<string, IssueError> =>
  db
    .insert(issues)
    .values({
      projectId: input.projectId,
      fingerprint: input.fingerprint,
      type: input.type,
      title: input.title,
      location: input.location ?? null,
      level: input.level ?? null,
      firstSeen: toSeconds(input.timestamp),
      lastSeen: toSeconds(input.timestamp),
    })
    .onConflictDoUpdate({
      target: [issues.projectId, issues.fingerprint],
      set: {
        count: sql`${issues.count} + 1`,
        lastSeen: sql`excluded.last_seen`,
        level: sql`excluded.level`,
      },
    })
    .returning({ id: issues.id })
    .pipe(
      Effect.mapError(toUnavailable),
      Effect.flatMap((rows) =>
        rows.length === 0
          ? Effect.fail(new IssueError({ code: "Unavailable", cause: "Issue 写入没有返回行" }))
          : Effect.succeed(rows[0].id),
      ),
    );

export const listIssues = (
  db: Database,
  projectId: string,
  options: ListOptions,
): Effect.Effect<ReadonlyArray<Issue>, IssueError> => {
  const filter =
    options.status === undefined
      ? eq(issues.projectId, projectId)
      : and(eq(issues.projectId, projectId), eq(issues.status, options.status));

  return db
    .select()
    .from(issues)
    .where(filter)
    .orderBy(desc(issues.lastSeen))
    .limit(options.limit)
    .pipe(
      Effect.mapError(toUnavailable),
      Effect.flatMap((rows) => Effect.forEach(rows, decodeIssue)),
    );
};

export const setIssueStatus = (
  db: Database,
  projectId: string,
  issueId: string,
  status: IssueStatus,
): Effect.Effect<Issue, IssueError> =>
  db
    .update(issues)
    .set({ status })
    .where(and(eq(issues.projectId, projectId), eq(issues.id, issueId)))
    .returning()
    .pipe(
      Effect.mapError(toUnavailable),
      Effect.flatMap((rows) =>
        rows.length === 0
          ? Effect.fail(new IssueError({ code: "NotFound", cause: issueId }))
          : decodeIssue(rows[0]),
      ),
    );
