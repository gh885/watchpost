import { compileSearchExpression, type Queryable, whenSome } from "@watchpost/postgres"
import type { SearchExpressionNode } from "@watchpost/search"
import { and, eq, exists, or, sql } from "drizzle-orm"
import { Option } from "effect"

import { factScope, type FactScope, type FactSource } from "../fact-scope.ts"
import type { ListOptions } from "../issue-store.ts"
import { groupHashes, groupReleases, issues } from "../schema.ts"
import type { IssueSearchNode } from "../search/parse.ts"
import { factCondition, isFactCondition, type FactCondition } from "./fact-conditions.ts"
import { buildFlags } from "./insights.ts"
import { listMetrics, matchesFacts, type IssueMetrics } from "./metrics.ts"
import { buildCondition, type ConditionContext } from "./search-conditions.ts"

const conjuncts = (node: IssueSearchNode): IssueSearchNode[] =>
  node.kind === "group" && node.operator === "and" ? node.children.flatMap(conjuncts) : [node]

const onlyFacts = (node: IssueSearchNode): node is SearchExpressionNode<FactCondition> =>
  node.kind === "condition" ? isFactCondition(node.condition) : node.children.every(onlyFacts)

const hasFacts = (node: IssueSearchNode): boolean =>
  node.kind === "condition" ? isFactCondition(node.condition) : node.children.some(hasFacts)

const compile = (
  nodes: readonly IssueSearchNode[],
  context: ConditionContext,
  source?: FactSource,
) =>
  and(
    ...nodes.map((node) =>
      compileSearchExpression(node, (condition) => {
        if (!isFactCondition(condition)) return buildCondition(context, condition)
        return source === undefined ? sql`false` : factCondition(source, condition)
      }),
    ),
  )

export const issueConditions = (
  db: Queryable,
  options: ListOptions,
  expression: IssueSearchNode | null,
  startDate: Date,
  referenceDate: Date,
  filterByTime: boolean,
) => {
  const terms = expression === null ? [] : conjuncts(expression)
  const facts = terms.filter(onlyFacts)
  const mixed = terms.filter((node) => hasFacts(node) && !onlyFacts(node))
  const metadata = terms.filter((node) => !hasFacts(node))
  const filters = factScope(
    options.environments,
    Option.map(options.release, (release) => release.version),
  )
  const base: FactScope = (source) =>
    and(
      filters(source),
      ...facts.map((node) =>
        compileSearchExpression(node, (condition) => factCondition(source, condition)),
      ),
    )
  const context = (metrics: IssueMetrics): ConditionContext => ({
    metrics,
    referenceDate,
    flags: buildFlags({ db, metrics, startDate, referenceDate }),
  })
  const baseMetrics = listMetrics(db, base, startDate, referenceDate)
  const mixedContext = context(baseMetrics)
  const scope: FactScope =
    mixed.length === 0
      ? base
      : (source) =>
          and(
            base(source),
            exists(
              db
                .select({ one: sql`1` })
                .from(issues)
                .where(
                  and(
                    eq(issues.id, source.issueId),
                    eq(issues.projectId, source.projectId),
                    compile(mixed, mixedContext, source),
                  ),
                ),
            ),
          )
  const metrics =
    mixed.length === 0 ? baseMetrics : listMetrics(db, scope, startDate, referenceDate)
  const requiresFact = filterByTime || options.environments.length > 0 || facts.length > 0
  const match =
    requiresFact || mixed.length > 0
      ? matchesFacts(db, filterByTime ? metrics.current : scope)
      : undefined
  const conditions = [
    whenSome(options.status, (status) => eq(issues.status, status)),
    whenSome(options.level, (level) => eq(issues.level, level)),
    whenSome(options.release, ({ id }) =>
      exists(
        db
          .select({ value: sql`1` })
          .from(groupReleases)
          .innerJoin(groupHashes, eq(groupHashes.id, groupReleases.hashId))
          .where(and(eq(groupHashes.issueId, issues.id), eq(groupReleases.releaseId, id))),
      ),
    ),
    filterByTime ? sql`${issues.lastSeen} >= ${startDate}` : undefined,
    compile(metadata, context(metrics)),
    requiresFact ? match : or(match, compile(mixed, mixedContext)),
  ]
  return { conditions, metrics, scope }
}
