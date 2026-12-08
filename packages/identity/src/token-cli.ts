import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { ProjectIdSchema, SlugSchema } from "@watchpost/interfaces"
import { databaseUrl } from "@watchpost/config"
import { Database, Db, live as postgres } from "@watchpost/postgres"
import { ConfigProvider, Console, Effect, Layer, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"
import { eq } from "drizzle-orm"
import { AuthScopeSchema, READ_SCOPE_VALUES, type AuthScope } from "./token.ts"
import { authTokenProjects, authTokens, organizations, users } from "./postgres/schema.ts"

const emailSchema = Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+$/u))

const connection = Layer.unwrap(Effect.map(databaseUrl, (url) => postgres({ url }))).pipe(
  Layer.orDie,
)

const splitList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "")

const outputSchema = Schema.Struct({
  tokenId: Schema.String,
  scopes: Schema.Array(AuthScopeSchema),
  token: Schema.String,
})

const issueToken = Command.make(
  "issue-token",
  {
    name: Argument.String("name").pipe(
      Argument.withSchema(Schema.String.check(Schema.isMinLength(1))),
    ),
    email: Flag.String("email").pipe(Flag.withSchema(emailSchema), Flag.optional),
    organization: Flag.String("organization").pipe(Flag.withSchema(SlugSchema), Flag.optional),
    scopes: Flag.String("scopes").pipe(Flag.withSchema(Schema.String)),
    projects: Flag.String("projects").pipe(Flag.optional),
    expiresInDays: Flag.Int("expires-in-days").pipe(Flag.optional),
  },
  Effect.fn("identity.issueToken")(function* ({
    name,
    email,
    organization,
    scopes,
    projects,
    expiresInDays,
  }) {
    const granted = yield* Schema.decodeUnknownEffect(Schema.Array(AuthScopeSchema))(
      splitList(scopes),
    ).pipe(Effect.orDie)
    const projectIds = yield* Schema.decodeEffect(Schema.Array(ProjectIdSchema))(
      splitList(Option.getOrElse(projects, () => "")),
    ).pipe(Effect.orDie)
    const database = yield* Database
    const db = yield* Db
    const digest = yield* Digest.Digest
    const random = yield* SecureRandom.SecureRandom

    const subject: { userId: Option.Option<string>; organizationId: Option.Option<string> } =
      yield* Option.match(email, {
        onNone: () =>
          Option.match(organization, {
            onNone: () => Effect.die("需要 --email 或 --organization"),
            onSome: (slug) =>
              Effect.gen(function* () {
                const rows = yield* db
                  .select({ id: organizations.id })
                  .from(organizations)
                  .where(eq(organizations.slug, slug))
                  .limit(1)
                const row = rows[0]
                if (row === undefined) return yield* Effect.die(`组织不存在: ${slug}`)
                const denied = granted.filter(
                  (scope) => !(READ_SCOPE_VALUES as readonly AuthScope[]).includes(scope),
                )
                if (denied.length > 0)
                  return yield* Effect.die(`组织 token 仅支持只读 scope: ${denied.join(", ")}`)
                return { userId: Option.none(), organizationId: Option.some(row.id) }
              }),
          }),
        onSome: (address) =>
          Option.match(organization, {
            onSome: () => Effect.die("--email 与 --organization 只能选一个"),
            onNone: () =>
              Effect.gen(function* () {
                const rows = yield* db
                  .select({ id: users.id })
                  .from(users)
                  .where(eq(users.email, address))
                  .limit(1)
                const row = rows[0]
                if (row === undefined) return yield* Effect.die(`用户不存在: ${address}`)
                return { userId: Option.some(row.id), organizationId: Option.none() }
              }),
          }),
      })

    const token = `${yield* random.uuidV4()}${yield* random.uuidV4()}`.replaceAll("-", "")
    const tokenHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
    const expiresAt = Option.match(expiresInDays, {
      onNone: () => Option.none(),
      onSome: (days) => Option.some(new Date(Date.now() + days * 24 * 60 * 60 * 1000)),
    })

    const tokenId = yield* database.transaction(
      Effect.gen(function* () {
        const tx = yield* Db
        const values: typeof authTokens.$inferInsert = {
          userId: Option.getOrNull(subject.userId),
          organizationId: Option.getOrNull(subject.organizationId),
          name,
          tokenHash,
          scopes: [...granted],
          expiresAt: Option.getOrNull(expiresAt),
        }
        const inserted = yield* tx
          .insert(authTokens)
          .values(values)
          .returning({ id: authTokens.id })
        const id = inserted[0]?.id
        if (id === undefined) return yield* Effect.die("创建 token 失败")
        if (projectIds.length > 0)
          yield* tx
            .insert(authTokenProjects)
            .values(projectIds.map((projectId) => ({ tokenId: id, projectId })))
        return id
      }),
    )

    const output = yield* Schema.encodeEffect(Schema.fromJsonString(outputSchema))({
      tokenId,
      scopes: granted,
      token,
    })
    yield* Console.log(output)
  }),
)

const runtimeLayers = Layer.mergeAll(
  NodeServices.layer,
  Digest.layerWebCrypto,
  SecureRandom.layerWebCrypto,
  ConfigProvider.layer(ConfigProvider.fromEnv()),
  connection.pipe(Layer.provide(NodeServices.layer)),
)

const program = issueToken.pipe(Command.run({ version: "0.0.0" }), Effect.provide(runtimeLayers))

NodeRuntime.runMain(program)
