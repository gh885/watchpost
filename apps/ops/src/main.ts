import { Command } from "effect/cli"

import { runCli } from "./cli.ts"
import { actionLogCommand } from "./commands/action-log.ts"
import { alertRuleCommand } from "./commands/alert-rule.ts"
import { configureProjectCommand } from "./commands/configure-project.ts"
import { databaseCommand } from "./commands/database.ts"
import { issueTokenCommand } from "./commands/issue-token.ts"
import { migrateCommand } from "./commands/migrate.ts"
import { orgTokensCommand } from "./commands/org-tokens.ts"
import { provisionIdentityCommand } from "./commands/provision-identity.ts"
import { provisionProjectCommand } from "./commands/provision-project.ts"
import { queueCommand } from "./commands/queue.ts"

const ops = Command.make("ops").pipe(
  Command.withDescription("Watchpost 运维管理命令"),
  Command.withSubcommands([
    migrateCommand,
    databaseCommand,
    provisionIdentityCommand,
    provisionProjectCommand,
    configureProjectCommand,
    issueTokenCommand,
    orgTokensCommand,
    actionLogCommand,
    alertRuleCommand,
    queueCommand,
  ]),
)

runCli(ops)
