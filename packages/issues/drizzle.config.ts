import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/postgres/schema.ts",
  out: "./drizzle",
  migrations: {
    table: "__drizzle_migrations_issues",
  },
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://watchpost:watchpost@localhost:5432/watchpost",
  },
});
