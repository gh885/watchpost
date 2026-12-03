import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { ConfigProvider, Console, Effect, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { Argument, Command, Flag } from "effect/cli"
import { ProjectIdSchema } from "@watchpost/interfaces"
import { Database, Db } from "@watchpost/postgres"
import { database } from "./database.ts"
import { projectKeys, projects, projectTokens } from "./postgres/schema.ts"

const provision = Command.make(
  "provision-project",
  {
    projectId: Argument.String("project-id").pipe(Argument.withSchema(ProjectIdSchema)),
    projectRoot: Flag.String("project-root").pipe(Flag.optional),
  },
  Effect.fn("projects.provision")(function* ({ projectId, projectRoot }) {
    const databaseLayer = yield* Database
    const random = yield* SecureRandom.SecureRandom
    const digest = yield* Digest.Digest
    const publicKey = (yield* random.uuidV4()).replaceAll("-", "")
    const token = `${yield* random.uuidV4()}${yield* random.uuidV4()}`.replaceAll("-", "")
    const tokenHash = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(token))
    yield* databaseLayer.transaction(
      Effect.gen(function* () {
        const db = yield* Db
        yield* db
          .insert(projects)
          .values({ id: projectId, projectRoot: Option.getOrNull(projectRoot) })
        yield* db.insert(projectKeys).values({ projectId, publicKey })
        yield* db.insert(projectTokens).values({ projectId, tokenHash })
      }),
    )
    yield* Console.log(JSON.stringify({ projectId, publicKey, token }))
  }, Effect.provide(database)),
)

provision.pipe(
  Command.run({ version: "0.0.0" }),
  Effect.provide([
    NodeServices.layer,
    Digest.layerWebCrypto,
    SecureRandom.layerWebCrypto,
    ConfigProvider.layer(ConfigProvider.fromEnv()),
  ]),
  NodeRuntime.runMain,
)
