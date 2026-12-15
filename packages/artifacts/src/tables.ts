import {
  boolean,
  customType,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
})

export const artifactChunks = snakeCase.table(
  "artifact_chunks",
  {
    organizationId: uuid().notNull(),
    checksum: text().notNull(),
    size: integer().notNull(),
    content: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.checksum] }),
    index("artifact_chunks_created_idx").on(table.createdAt),
  ],
)

export const artifactBlobs = snakeCase.table("artifact_blobs", {
  checksum: text().primaryKey(),
  size: integer().notNull(),
  content: bytea().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

export const artifactBundles = snakeCase.table(
  "artifact_bundles",
  {
    id: uuid().primaryKey(),
    organizationId: uuid().notNull(),
    checksum: text().notNull(),
    release: text(),
    dist: text(),
    size: integer().notNull(),
    artifactCount: integer().notNull(),
    hasDebugIds: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("artifact_bundles_organization_checksum_idx").on(
      table.organizationId,
      table.checksum,
    ),
    index("artifact_bundles_expires_idx").on(table.expiresAt),
  ],
)

export const artifactBundleFiles = snakeCase.table(
  "artifact_bundle_files",
  {
    bundleId: uuid()
      .notNull()
      .references(() => artifactBundles.id, { onDelete: "cascade" }),
    organizationId: uuid().notNull(),
    path: text().notNull(),
    url: text().notNull(),
    type: text().notNull(),
    debugId: text(),
  },
  (table) => [
    index("artifact_bundle_files_debug_idx").on(table.organizationId, table.debugId),
    index("artifact_bundle_files_bundle_idx").on(table.bundleId),
  ],
)

export const artifactBundleProjects = snakeCase.table(
  "artifact_bundle_projects",
  {
    bundleId: uuid()
      .notNull()
      .references(() => artifactBundles.id, { onDelete: "cascade" }),
    projectId: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.bundleId, table.projectId] }),
    index("artifact_bundle_projects_project_idx").on(table.projectId),
  ],
)
