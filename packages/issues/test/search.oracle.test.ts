/**
 * 本 oracle 负责 Issue 搜索查询词法切分与筛选语义的公开契约，在 `tokenizeSearchQuery(query)` 与 `parseIssueSearch(Option.some(query))` 的返回值上检查，覆盖 `src/search/query.ts#tokenizeSearchQuery` 与 `src/search/parse.ts#parseIssueSearch`。
 *
 * ```ts
 * tokenizeSearchQuery('is:ASSIGNED -level:ERROR "foo bar"') // → filter(key=is, value=ASSIGNED, negated=false)、filter(key=level, value=ERROR, negated=true)、text("foo bar")
 * parseIssueSearch(Option.some('is:unassigned -assigned:none')) // → requireUnassigned=true、requireAssigned=true
 * parseIssueSearch(Option.some('is:"" level:""')) // → 全部为空（空值筛选项被丢弃）
 * parseIssueSearch(Option.none()) // → 全部为空
 * ```
 *
 * 启动器把查询按空白切成块，引号内的空白不切分，引号内的 `\"` 还原为 `"`；块首的 `-` 表示否定，匹配 `key:value` 的块成为筛选项，其余成为文本词，空值不产生词。查询有两种观察：分词器保留筛选项键的原始大小写与值原文；解析器按键名不区分大小写分派，`is`、`level`、`priority` 的值归一化为小写并按枚举校验，`environment` 与 `assigned` 的值保留原文，列表去重并保持首次出现顺序，`is:*` 与 `assigned:none` 只置布尔标记，未知键与未知枚举值被忽略。
 *
 * 对任意词序列，分词器为每个非空词产出一个词项，顺序、类型、键、值与否定标记均与输入一致；解析器产出的列表与标记正好等于按上述语义逐词归并的结果，不因词间空白、首尾空白或重复词而改变。分词器崩溃、丢词、错判否定或解不开转义，以及解析器漏掉或错置任一列表、标记、大小写归一，都会让对应词项在返回中多出、缺失或不同。
 *
 * 对任意字符串（含未闭合引号、反斜杠与孤立代理项），分词与解析都不抛错，且返回的词项与解析结果结构合法、列表去重、枚举值受控。
 *
 * 前两条语义律的模型直接从结构化词序列计算期望，不解析渲染后的查询字符串；驱动只把渲染后的查询交给生产入口并记录返回值，检查在 `tokens` 与 `parsed` 检查点做完整比较。渲染器在值含空白、引号、空串或文本词像筛选项/以 `-` 开头时加引号并转义引号，查询字符串只用于驱动。鲁棒性律的驱动捕获生产异常并记录为 `thrown` 观察，检查逐项验证结构与枚举约束。
 *
 * 限制：前两条语义律不定义反斜杠本身作为转义符（词值字母表不含 `\`，以避免末尾反斜杠吞掉后续词项），也不定义未闭合引号或半截 `key:` 的语义；这些输入只受鲁棒性律约束。
 */
import {
  differs,
  oracleProperty,
  pass,
  violation,
  type FixedHistory,
  type Observation,
  type OracleLaw,
} from "@tanstack/oracles"
import { Option } from "effect"
import {
  array,
  boolean,
  constant,
  constantFrom,
  oneof,
  record as arbRecord,
  string,
  type Arbitrary,
} from "fast-check"

import { parseIssueSearch } from "../src/search/parse.ts"
import { tokenizeSearchQuery } from "../src/search/query.ts"

const STATUSES: readonly string[] = ["unresolved", "resolved", "ignored"]
const LEVELS: readonly string[] = ["fatal", "error", "warning", "info", "debug"]
const PRIORITIES: readonly string[] = ["high", "medium", "low"]

const TOKENIZE_LAW_NAME = "分词与引号否定语法"
const PARSE_LAW_NAME = "筛选项与文本词语义"
const ROBUSTNESS_LAW_NAME = "任意输入不抛错且结构合法"

const tokenizeLaw: OracleLaw = {
  statement:
    "对任意合法词序列，分词器为每个非空词原样产出一个词项，保持顺序、类型、键、值与否定标记",
  authority: "packages/issues/src/search/query.ts 与 docs/roadmap.md（Sentry 查询语法子集）",
  limits: "词值不含反斜杠；未闭合引号与无值的半截 key: 不在词法域内",
}

const parseLaw: OracleLaw = {
  statement:
    "对任意合法词序列，解析结果等于按大小写归一化、枚举校验、原文保留与去重规则逐词归并出的列表与布尔标记",
  authority:
    "packages/issues/src/search/parse.ts 与 packages/issues/src/issue/postgres/list/conditions.ts",
  limits: "只覆盖服务端解析结果，不验证 SQL 拼接；未闭合引号与半截 key: 不在词法域内",
}

const robustnessLaw: OracleLaw = {
  statement:
    "对任意字符串输入，分词与解析都不抛错，返回的词项与解析结果结构合法、列表去重、枚举值受控",
  authority:
    "packages/issues/src/search/query.ts 与 packages/issues/src/search/parse.ts 的公开返回类型",
  limits: "只验证结构与枚举约束，不判断畸形输入的具体切词语义",
}

type FilterTerm = {
  readonly kind: "filter"
  readonly key: string
  readonly value: string
  readonly negated: boolean
  readonly forceQuote: boolean
}

type TextTerm = {
  readonly kind: "text"
  readonly value: string
  readonly negated: boolean
  readonly forceQuote: boolean
}

type QueryTerm = FilterTerm | TextTerm

type QueryHistory = {
  readonly terms: readonly QueryTerm[]
  readonly separator: string
  readonly leading: boolean
  readonly trailing: boolean
}

type QueryPlan = {
  readonly query: string
  readonly terms: readonly QueryTerm[]
}

type Token =
  | {
      readonly type: "filter"
      readonly key: string
      readonly value: string
      readonly negated: boolean
    }
  | {
      readonly type: "text"
      readonly value: string
      readonly negated: boolean
    }

type ExpectedSearch = {
  texts: string[]
  excludedTexts: string[]
  statuses: string[]
  excludedStatuses: string[]
  levels: string[]
  excludedLevels: string[]
  priorities: string[]
  excludedPriorities: string[]
  environments: string[]
  excludedEnvironments: string[]
  assigneeIds: string[]
  excludedAssigneeIds: string[]
  requireAssigned: boolean
  requireUnassigned: boolean
  requireNew: boolean
  excludeNew: boolean
  requireOngoing: boolean
  excludeOngoing: boolean
  requireEscalating: boolean
  excludeEscalating: boolean
  requireRegressed: boolean
  excludeRegressed: boolean
}

const VALUE_CHARS: readonly string[] = [
  ...`abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 _-.:/"'+,;=()[]{}!?@#$%^&*|~<>`.split(
    "",
  ),
  "中",
  "🚀",
]

const IS_KEYS = ["is", "IS", "Is"] as const
const LEVEL_KEYS = ["level", "LEVEL", "Level"] as const
const PRIORITY_KEYS = ["priority", "Priority", "PRIORITY"] as const
const ENVIRONMENT_KEYS = ["environment", "Environment", "ENVIRONMENT"] as const
const ASSIGNED_KEYS = ["assigned", "Assigned", "ASSIGNED"] as const
const UNKNOWN_KEYS = ["browser", "Browser", "user.email", "foo", "x_1"] as const

const IS_VALUES = [
  "assigned",
  "ASSIGNED",
  "Assigned",
  "unassigned",
  "UNASSIGNED",
  "new",
  "NEW",
  "ongoing",
  "ONGOING",
  "escalating",
  "ESCALATING",
  "regressed",
  "REGRESSED",
  "unresolved",
  "UNRESOLVED",
  "resolved",
  "RESOLVED",
  "ignored",
  "IGNORED",
  "bogus",
  "",
] as const

const LEVEL_VALUES = [
  "fatal",
  "FATAL",
  "error",
  "ERROR",
  "warning",
  "WARNING",
  "info",
  "INFO",
  "debug",
  "DEBUG",
  "verbose",
  "",
] as const

const PRIORITY_VALUES = ["high", "HIGH", "medium", "MEDIUM", "low", "LOW", "urgent", ""] as const

const ASSIGNED_VALUES = ["none", "NONE", "None", "alice", "Alice", "user-123", "bob", ""] as const

const safeStringArb: Arbitrary<string> = array(constantFrom(...VALUE_CHARS), {
  maxLength: 16,
}).map(
  (chars) => chars.join(""),
  (text: unknown) => (typeof text === "string" ? Array.from(text) : []),
)

const filterTermArb = (
  keys: readonly string[],
  valueArb: Arbitrary<string>,
): Arbitrary<FilterTerm> =>
  arbRecord({
    kind: constant("filter"),
    key: constantFrom(...keys),
    value: valueArb,
    negated: boolean(),
    forceQuote: boolean(),
  })

const textTermArb: Arbitrary<TextTerm> = arbRecord({
  kind: constant("text"),
  value: safeStringArb,
  negated: boolean(),
  forceQuote: boolean(),
})

const termArbitrary: Arbitrary<QueryTerm> = oneof(
  filterTermArb(IS_KEYS, constantFrom(...IS_VALUES)),
  filterTermArb(LEVEL_KEYS, constantFrom(...LEVEL_VALUES)),
  filterTermArb(PRIORITY_KEYS, constantFrom(...PRIORITY_VALUES)),
  filterTermArb(ENVIRONMENT_KEYS, safeStringArb),
  filterTermArb(ASSIGNED_KEYS, constantFrom(...ASSIGNED_VALUES)),
  filterTermArb(UNKNOWN_KEYS, safeStringArb),
  textTermArb,
)

const historyArbitrary: Arbitrary<QueryHistory> = arbRecord({
  terms: array(termArbitrary, { maxLength: 6 }),
  separator: constantFrom(" ", "  ", "\t", "\n"),
  leading: boolean(),
  trailing: boolean(),
})

const filterCapableText = (value: string): boolean => /^[A-Za-z][A-Za-z0-9_.]*:/.test(value)

const needsQuote = (term: QueryTerm): boolean => {
  const { value } = term
  if (value === "" || /[\s"]/u.test(value)) return true
  if (term.kind === "text") {
    if (value.startsWith("-") && value !== "-") return true
    if (filterCapableText(value)) return true
  }
  return false
}

const quoteValue = (value: string): string => `"${value.replaceAll('"', '\\"')}"`

const renderTerm = (term: QueryTerm): string => {
  const body = needsQuote(term) || term.forceQuote ? quoteValue(term.value) : term.value
  return term.kind === "filter"
    ? `${term.negated ? "-" : ""}${term.key}:${body}`
    : `${term.negated ? "-" : ""}${body}`
}

const renderHistory = (history: QueryHistory): QueryPlan => {
  const parts = [
    ...(history.leading ? [""] : []),
    ...history.terms.map(renderTerm),
    ...(history.trailing ? [""] : []),
  ]
  return { query: parts.join(history.separator), terms: history.terms }
}

const expectedTokens = (plan: QueryPlan): readonly Token[] =>
  plan.terms.flatMap((term): readonly Token[] => {
    if (term.value === "") return []
    return [
      term.kind === "filter"
        ? { type: "filter", key: term.key, value: term.value, negated: term.negated }
        : { type: "text", value: term.value, negated: term.negated },
    ]
  })

const pushUnique = (list: string[], value: string): void => {
  if (!list.includes(value)) list.push(value)
}

const emptyExpectedSearch = (): ExpectedSearch => ({
  texts: [],
  excludedTexts: [],
  statuses: [],
  excludedStatuses: [],
  levels: [],
  excludedLevels: [],
  priorities: [],
  excludedPriorities: [],
  environments: [],
  excludedEnvironments: [],
  assigneeIds: [],
  excludedAssigneeIds: [],
  requireAssigned: false,
  requireUnassigned: false,
  requireNew: false,
  excludeNew: false,
  requireOngoing: false,
  excludeOngoing: false,
  requireEscalating: false,
  excludeEscalating: false,
  requireRegressed: false,
  excludeRegressed: false,
})

const expectedSearch = (plan: QueryPlan): ExpectedSearch => {
  const expected = emptyExpectedSearch()
  for (const term of plan.terms) {
    if (term.value === "") continue
    if (term.kind === "text") {
      pushUnique(term.negated ? expected.excludedTexts : expected.texts, term.value)
      continue
    }
    const key = term.key.toLowerCase()
    const lower = term.value.toLowerCase()
    if (key === "is") {
      if (lower === "assigned") {
        if (term.negated) expected.requireUnassigned = true
        else expected.requireAssigned = true
      } else if (lower === "unassigned") {
        if (term.negated) expected.requireAssigned = true
        else expected.requireUnassigned = true
      } else if (lower === "new") {
        if (term.negated) expected.excludeNew = true
        else expected.requireNew = true
      } else if (lower === "ongoing") {
        if (term.negated) expected.excludeOngoing = true
        else expected.requireOngoing = true
      } else if (lower === "escalating") {
        if (term.negated) expected.excludeEscalating = true
        else expected.requireEscalating = true
      } else if (lower === "regressed") {
        if (term.negated) expected.excludeRegressed = true
        else expected.requireRegressed = true
      } else if (STATUSES.includes(lower)) {
        pushUnique(term.negated ? expected.excludedStatuses : expected.statuses, lower)
      }
    } else if (key === "level") {
      if (LEVELS.includes(lower)) {
        pushUnique(term.negated ? expected.excludedLevels : expected.levels, lower)
      }
    } else if (key === "priority") {
      if (PRIORITIES.includes(lower)) {
        pushUnique(term.negated ? expected.excludedPriorities : expected.priorities, lower)
      }
    } else if (key === "environment") {
      pushUnique(term.negated ? expected.excludedEnvironments : expected.environments, term.value)
    } else if (key === "assigned") {
      if (lower === "none") {
        if (term.negated) expected.requireAssigned = true
        else expected.requireUnassigned = true
      } else {
        pushUnique(term.negated ? expected.excludedAssigneeIds : expected.assigneeIds, term.value)
      }
    }
  }
  return expected
}

const REQUIRED_STATES = ["否定", "引号"] as const

const MEASURED_STATES = ["空查询", "filter", "text", "转义引号", "空值", "非ASCII"] as const

const hasNonAscii = (value: string): boolean => {
  for (const char of value) {
    const codePoint = char.codePointAt(0)
    if (codePoint !== undefined && codePoint > 0x7f) return true
  }
  return false
}

const reachedStates = (plan: QueryPlan): readonly string[] => {
  const states = new Set<string>()
  if (plan.terms.length === 0) states.add("空查询")
  for (const term of plan.terms) {
    states.add(term.kind)
    if (term.negated) states.add("否定")
    if (needsQuote(term) || term.forceQuote) states.add("引号")
    if (term.value.includes('"')) states.add("转义引号")
    if (term.value === "") states.add("空值")
    if (hasNonAscii(term.value)) states.add("非ASCII")
  }
  return [...states]
}

const observationValue = (observations: readonly Observation[], checkpoint: string): unknown =>
  observations.find((entry) => entry.checkpoint === checkpoint)?.value

const fixedHistories: readonly FixedHistory<QueryHistory>[] = [
  {
    name: "空查询",
    history: { terms: [], separator: " ", leading: false, trailing: false },
  },
  {
    name: "否定与引号",
    history: {
      terms: [
        { kind: "filter", key: "IS", value: "ASSIGNED", negated: true, forceQuote: false },
        {
          kind: "filter",
          key: "environment",
          value: "prod west",
          negated: false,
          forceQuote: true,
        },
        { kind: "text", value: 'a "quoted" term', negated: true, forceQuote: true },
        { kind: "text", value: "is:new", negated: false, forceQuote: true },
        { kind: "text", value: "-", negated: false, forceQuote: false },
      ],
      separator: "  ",
      leading: true,
      trailing: false,
    },
  },
  {
    name: "枚举归一与去重",
    history: {
      terms: [
        { kind: "filter", key: "is", value: "resolved", negated: false, forceQuote: false },
        { kind: "filter", key: "IS", value: "RESOLVED", negated: true, forceQuote: true },
        { kind: "filter", key: "level", value: "ERROR", negated: false, forceQuote: false },
        { kind: "filter", key: "priority", value: "high", negated: false, forceQuote: false },
        { kind: "filter", key: "environment", value: "Prod", negated: true, forceQuote: false },
      ],
      separator: " ",
      leading: false,
      trailing: true,
    },
  },
  {
    name: "未知键与空值",
    history: {
      terms: [
        { kind: "filter", key: "browser", value: "chrome", negated: false, forceQuote: false },
        { kind: "filter", key: "is", value: "", negated: false, forceQuote: true },
        { kind: "filter", key: "level", value: "", negated: true, forceQuote: true },
        { kind: "filter", key: "assigned", value: "", negated: false, forceQuote: true },
        { kind: "text", value: "", negated: true, forceQuote: true },
      ],
      separator: " ",
      leading: false,
      trailing: false,
    },
  },
  {
    name: "is 标记正向",
    history: {
      terms: [
        { kind: "filter", key: "is", value: "assigned", negated: false, forceQuote: false },
        { kind: "filter", key: "is", value: "new", negated: false, forceQuote: false },
        { kind: "filter", key: "is", value: "ongoing", negated: false, forceQuote: false },
        { kind: "filter", key: "is", value: "escalating", negated: false, forceQuote: false },
        { kind: "filter", key: "is", value: "regressed", negated: false, forceQuote: false },
        { kind: "filter", key: "assigned", value: "none", negated: false, forceQuote: false },
      ],
      separator: " ",
      leading: false,
      trailing: false,
    },
  },
  {
    name: "is 标记否定",
    history: {
      terms: [
        { kind: "filter", key: "is", value: "assigned", negated: true, forceQuote: false },
        { kind: "filter", key: "is", value: "unassigned", negated: true, forceQuote: false },
        { kind: "filter", key: "is", value: "new", negated: true, forceQuote: false },
        { kind: "filter", key: "is", value: "ongoing", negated: true, forceQuote: false },
        { kind: "filter", key: "is", value: "escalating", negated: true, forceQuote: false },
        { kind: "filter", key: "is", value: "regressed", negated: true, forceQuote: false },
      ],
      separator: " ",
      leading: false,
      trailing: false,
    },
  },
]

const BOUNDARY_FILTER_TERM: FilterTerm = {
  kind: "filter",
  key: "environment",
  value: "prod west",
  negated: true,
  forceQuote: true,
}

const constructedHistories = [
  {
    name: "否定引号边界",
    enters: ["否定", "引号"],
    build: (base: QueryHistory): QueryHistory => ({
      ...base,
      terms: [BOUNDARY_FILTER_TERM, ...base.terms].slice(0, 6),
    }),
  },
] as const

const corruptTokenTrace = (trace: readonly Observation[]): readonly Observation[] =>
  trace.map((entry) =>
    entry.checkpoint === "tokens" ? { checkpoint: entry.checkpoint, value: [] } : entry,
  )

const corruptParsedTrace = (trace: readonly Observation[]): readonly Observation[] =>
  trace.map((entry) =>
    entry.checkpoint === "parsed" ? { checkpoint: entry.checkpoint, value: {} } : entry,
  )

oracleProperty({
  id: "issues.search.tokenize",
  law: tokenizeLaw,
  work: { ratio: 1 },
  owns: ["src/search/query.ts#tokenizeSearchQuery"],
  histories: {
    arbitrary: historyArbitrary,
    runs: 100,
    fixedSeeds: [1],
    fixed: fixedHistories,
    constructed: constructedHistories,
    states: REQUIRED_STATES,
    measured: MEASURED_STATES,
  },
  resolve: renderHistory,
  reached: reachedStates,
  model: (plan) => expectedTokens(plan),
  driver: (plan, observe) => {
    observe("tokens", tokenizeSearchQuery(plan.query))
  },
  check: (_plan, observations, expected) =>
    differs("tokens", TOKENIZE_LAW_NAME, observationValue(observations, "tokens"), expected) ??
    pass,
  calibrations: [
    {
      name: "丢失全部词项",
      law: TOKENIZE_LAW_NAME,
      history: { fixed: "否定与引号" },
      corrupt: corruptTokenTrace,
    },
  ],
})

oracleProperty({
  id: "issues.search.parse",
  law: parseLaw,
  owns: ["src/search/parse.ts#parseIssueSearch"],
  histories: {
    arbitrary: historyArbitrary,
    runs: 100,
    fixedSeeds: [1],
    fixed: fixedHistories,
    constructed: constructedHistories,
    states: REQUIRED_STATES,
    measured: MEASURED_STATES,
  },
  resolve: renderHistory,
  reached: reachedStates,
  model: (plan) => expectedSearch(plan),
  driver: (plan, observe) => {
    observe("parsed", parseIssueSearch(Option.some(plan.query)))
  },
  check: (_plan, observations, expected) =>
    differs("parsed", PARSE_LAW_NAME, observationValue(observations, "parsed"), expected) ?? pass,
  calibrations: [
    {
      name: "返回空解析结果",
      law: PARSE_LAW_NAME,
      history: { fixed: "否定与引号" },
      corrupt: corruptParsedTrace,
    },
  ],
})

const asRecord = (value: unknown): object | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value : undefined

const readField = (record: object, field: string): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(record, field)
  if (descriptor === undefined || !("value" in descriptor)) return undefined
  const fieldValue: unknown = descriptor.value
  return fieldValue
}

const asUnknownArray = (value: unknown): readonly unknown[] | undefined =>
  Array.isArray(value) ? (value as readonly unknown[]) : undefined

const stringArrayProblem = (
  value: unknown,
  name: string,
  allowed?: readonly string[],
): string | undefined => {
  const items = asUnknownArray(value)
  if (items === undefined) return `${name} 必须是数组`
  const seen = new Set<string>()
  for (const item of items) {
    if (typeof item !== "string") return `${name} 只能包含字符串`
    if (seen.has(item)) return `${name} 不得包含重复项`
    seen.add(item)
    if (allowed !== undefined && !allowed.includes(item)) {
      return `${name} 包含非法值 ${JSON.stringify(item)}`
    }
  }
  return undefined
}

const tokensProblem = (value: unknown): string | undefined => {
  const entries = asUnknownArray(value)
  if (entries === undefined) return "tokens 必须是数组"
  for (const [index, entry] of entries.entries()) {
    const record = asRecord(entry)
    if (record === undefined) return `tokens[${String(index)}] 必须是对象`
    const type = readField(record, "type")
    if (type === "filter") {
      if (
        typeof readField(record, "key") !== "string" ||
        typeof readField(record, "value") !== "string" ||
        typeof readField(record, "negated") !== "boolean"
      ) {
        return `tokens[${String(index)}] 筛选项字段类型错误`
      }
    } else if (type === "text") {
      if (
        typeof readField(record, "value") !== "string" ||
        typeof readField(record, "negated") !== "boolean"
      ) {
        return `tokens[${String(index)}] 文本词字段类型错误`
      }
    } else {
      return `tokens[${String(index)}] 类型未知`
    }
  }
  return undefined
}

const PARSED_ARRAY_FIELDS = [
  ["texts", undefined],
  ["excludedTexts", undefined],
  ["statuses", STATUSES],
  ["excludedStatuses", STATUSES],
  ["levels", LEVELS],
  ["excludedLevels", LEVELS],
  ["priorities", PRIORITIES],
  ["excludedPriorities", PRIORITIES],
  ["environments", undefined],
  ["excludedEnvironments", undefined],
  ["assigneeIds", undefined],
  ["excludedAssigneeIds", undefined],
] as const

const PARSED_FLAG_FIELDS = [
  "requireAssigned",
  "requireUnassigned",
  "requireNew",
  "excludeNew",
  "requireOngoing",
  "excludeOngoing",
  "requireEscalating",
  "excludeEscalating",
  "requireRegressed",
  "excludeRegressed",
] as const

const parsedProblem = (value: unknown): string | undefined => {
  const record = asRecord(value)
  if (record === undefined) return "parsed 必须是对象"
  for (const [field, allowed] of PARSED_ARRAY_FIELDS) {
    const problem = stringArrayProblem(readField(record, field), field, allowed)
    if (problem !== undefined) return problem
  }
  for (const field of PARSED_FLAG_FIELDS) {
    if (typeof readField(record, field) !== "boolean") return `${field} 必须是布尔值`
  }
  return undefined
}

const corruptRobustnessTrace = (trace: readonly Observation[]): readonly Observation[] => [
  ...trace,
  { checkpoint: "thrown", value: "TypeError: 注入的异常" },
]

oracleProperty({
  id: "issues.search.robustness",
  law: robustnessLaw,
  owns: ["src/search/parse.ts#parseIssueSearch", "src/search/query.ts#tokenizeSearchQuery"],
  histories: {
    arbitrary: string({ maxLength: 80 }),
    runs: 100,
    fixedSeeds: [1],
    fixed: [
      { name: "未闭合引号", history: 'level:"abc def' },
      { name: "反斜杠与引号", history: 'a\\b"c' },
      { name: "空引号", history: '-""' },
      { name: "半截筛选项", history: "is:" },
    ],
  },
  model: () => null,
  driver: (query, observe) => {
    try {
      const tokens = tokenizeSearchQuery(query)
      const parsed = parseIssueSearch(Option.some(query))
      observe("result", { tokens, parsed })
    } catch (error) {
      observe("thrown", error instanceof Error ? `${error.name}: ${error.message}` : String(error))
    }
  },
  check: (_query, observations, _expected) => {
    const thrown = observations.find((entry) => entry.checkpoint === "thrown")
    if (thrown !== undefined) {
      return violation("thrown", "任意查询字符串都不应抛错", ROBUSTNESS_LAW_NAME, {
        actual: thrown.value,
        expected: null,
      })
    }
    const result = asRecord(observationValue(observations, "result"))
    if (result === undefined) {
      return violation("result", "驱动必须记录返回结果", ROBUSTNESS_LAW_NAME)
    }
    const tokensError = tokensProblem(readField(result, "tokens"))
    if (tokensError !== undefined) {
      return violation("tokens", tokensError, ROBUSTNESS_LAW_NAME)
    }
    const parsedError = parsedProblem(readField(result, "parsed"))
    if (parsedError !== undefined) {
      return violation("parsed", parsedError, ROBUSTNESS_LAW_NAME)
    }
    return pass
  },
  calibrations: [
    {
      name: "生产抛出异常",
      law: ROBUSTNESS_LAW_NAME,
      history: { fixed: "未闭合引号" },
      corrupt: corruptRobustnessTrace,
    },
  ],
})
