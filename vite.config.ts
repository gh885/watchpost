import { resolve } from "node:path"
import { env } from "node:process"

import { antipattern, correctness, strict } from "@effect/tsgo/oxlint-presets"
import { RECOMMENDED_RULES } from "oxlint-plugin-react-doctor"
import { defineConfig } from "vite-plus"
import { configDefaults } from "vite-plus/test/config"

const isCi = env.CI !== undefined && env.CI !== "" && env.CI !== "false" && env.CI !== "0"
const changedTestBase = env.WATCHPOST_TEST_BASE?.match(/^[a-f\d]{40}$/u)?.[0]
const changedTestArgs = changedTestBase === undefined ? "" : ` --changed ${changedTestBase}`

const effectImportRestriction = {
  group: ["effect/[A-Z]*"],
  caseSensitive: true,
  message: "Effect 核心从 effect 命名导入，子系统保留官方子路径。",
}

const grabBagImportRestriction = {
  group: [
    "**/utils",
    "**/utils.*",
    "./utils",
    "./utils.*",
    "**/helpers",
    "**/helpers.*",
    "./helpers",
    "./helpers.*",
    "**/constants",
    "**/constants.*",
    "./constants",
    "./constants.*",
  ],
  message: "按职责命名模块，不建 utils、helpers、constants 集合文件。",
}

const configImportRestriction = {
  name: "effect",
  importNames: ["Config"],
  message: "部署配置只能集中在 @watchpost/runtime 与各应用 config 模块中读取。",
}

const nullishOrRestriction = {
  object: "Option",
  property: "fromNullishOr",
  message:
    "fromNullishOr 仅限第三方 null/undefined 同义的协议边界；内部存储行与输入用 fromNullOr / fromUndefinedOr。",
}

const storageImportRestriction = {
  group: [
    "drizzle-orm",
    "drizzle-orm/*",
    "effect/sql",
    "effect/sql/*",
    "@watchpost/postgres",
    "@watchpost/postgres/*",
    "@watchpost/runtime",
    "@watchpost/runtime/*",
    "@watchpost/*/db",
  ],
  message: "浏览器、契约与纯逻辑包不依赖存储、服务与运行时实现。",
}

const purePackageImportRestriction = {
  group: [
    ...storageImportRestriction.group,
    "better-auth",
    "better-auth/*",
    "@watchpost/eventstore",
    "@watchpost/eventstore/*",
    "@watchpost/issues",
    "@watchpost/issues/*",
    "@watchpost/projects",
    "@watchpost/projects/*",
    "@watchpost/identity",
    "@watchpost/identity/*",
    "@watchpost/inbox",
    "@watchpost/inbox/*",
    "@watchpost/alerts",
    "@watchpost/alerts/*",
    "@watchpost/artifacts",
    "@watchpost/artifacts/*",
    "@watchpost/releases",
    "@watchpost/releases/*",
    "@watchpost/traces",
    "@watchpost/traces/*",
    "@watchpost/monitors",
    "@watchpost/monitors/*",
    "@watchpost/ingest",
    "@watchpost/ingest/*",
    "@watchpost/contract",
    "@watchpost/contract/*",
  ],
  message: "纯逻辑包不依赖存储、服务、运行时与其他领域实现。",
}

const postgresConnectionImportRestriction = {
  group: [
    "drizzle-orm/postgres",
    "drizzle-orm/postgres/*",
    "drizzle-orm/node-postgres",
    "drizzle-orm/node-postgres/*",
    "pg",
    "pg/*",
  ],
  message: "仅 @watchpost/postgres 创建数据库连接。",
}

const iconImportRestriction = {
  name: "@sentry/icons",
  message: "图标从 @sentry/icons 显式子路径导入。",
}

const browserImportRestrictions = {
  paths: [
    configImportRestriction,
    { name: "drizzle-orm", message: "浏览器与契约不能依赖存储实现。" },
    { name: "better-auth", message: "浏览器与契约不能依赖服务端认证实现。" },
  ],
  patterns: [
    effectImportRestriction,
    grabBagImportRestriction,
    postgresConnectionImportRestriction,
    storageImportRestriction,
    {
      group: ["@watchpost/failure/*"],
      message: "failure 包没有浏览器安全的子路径。",
    },
  ],
}

const consoleImportRestrictions = {
  paths: [...browserImportRestrictions.paths, iconImportRestriction],
  patterns: [
    ...browserImportRestrictions.patterns,
    {
      group: [
        "@watchpost/alerts",
        "@watchpost/alerts/*",
        "@watchpost/audit",
        "@watchpost/audit/*",
        "@watchpost/artifacts",
        "@watchpost/artifacts/*",
        "@watchpost/envelope",
        "@watchpost/envelope/*",
        "@watchpost/events",
        "@watchpost/events/*",
        "@watchpost/eventstore",
        "@watchpost/eventstore/*",
        "@watchpost/failure",
        "@watchpost/identity",
        "@watchpost/identity/*",
        "@watchpost/inbox",
        "@watchpost/inbox/*",
        "@watchpost/ingest",
        "@watchpost/ingest/*",
        "@watchpost/issues",
        "@watchpost/issues/*",
        "@watchpost/monitors",
        "@watchpost/monitors/*",
        "@watchpost/projects",
        "@watchpost/projects/*",
        "@watchpost/releases",
        "@watchpost/releases/*",
        "@watchpost/search",
        "@watchpost/search/*",
        "@watchpost/testing",
        "@watchpost/testing/*",
        "@watchpost/traces",
        "@watchpost/traces/*",
        "@watchpost/wire",
        "@watchpost/wire/*",
      ],
      message: "前端只从 @watchpost/contract 导入内部词汇与契约。",
    },
    {
      group: ["../**"],
      message: "跨目录导入使用 #/，UI 内部使用 @/；同目录保留相对路径。",
    },
    {
      group: ["#/ui/**"],
      message: "UI 导入使用 @/，不从 #/ui/ 导入。",
    },
  ],
}

export default defineConfig({
  devtools: false,
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    semi: false,
    sortImports: true,
    ignorePatterns: [
      "apps/console/src/ui/components/ui/**",
      "apps/console/src/routeTree.gen.ts",
      "tests/fixtures/**",
    ],
  },
  lint: {
    ignorePatterns: [
      "apps/console/src/ui/components/ui/**",
      "apps/console/src/routeTree.gen.ts",
      "tests/fixtures/**",
    ],
    extends: [correctness, antipattern, strict],
    plugins: [
      "react",
      "typescript",
      "unicorn",
      "oxc",
      "eslint",
      "import",
      "promise",
      "node",
      "jsx-a11y",
    ],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "shadcn", specifier: "@shadcn/lint" },
      { name: "react-doctor", specifier: "oxlint-plugin-react-doctor" },
      { name: "watchpost", specifier: "./lint/watchpost.ts" },
    ],
    categories: {
      suspicious: "error",
      perf: "error",
    },
    settings: {
      "react-doctor": {
        capabilities: ["react-compiler"],
      },
    },
    rules: {
      "watchpost/no-comments": "error",
      "watchpost/no-conditional-spread": "error",
      "eslint/no-nested-ternary": "error",
      "watchpost/package-layout": "error",
      "watchpost/model-leaf": "error",
      "watchpost/schema-leaf": "error",
      "watchpost/no-double-absence": "error",
      "no-restricted-properties": ["error", nullishOrRestriction],
      "react/react-in-jsx-scope": "off",
      "react/hooks": "off",
      "react/exhaustive-effect-dependencies": "off",
      "effecttsgo/unstable-api-usage": "off",
      eqeqeq: "error",
      "typescript/no-unnecessary-condition": "error",
      "typescript/strict-boolean-expressions": "error",
      "typescript/prefer-nullish-coalescing": "error",
      "typescript/no-non-null-assertion": "error",
      "typescript/prefer-optional-chain": "error",
      "typescript/no-misused-promises": "error",
      "typescript/switch-exhaustiveness-check": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/no-unsafe-assignment": "error",
      "typescript/no-unsafe-call": "error",
      "typescript/no-unsafe-member-access": "error",
      "typescript/no-unsafe-return": "error",
      "typescript/no-unsafe-argument": "error",
      "typescript/no-unsafe-enum-assignment": "error",
      "typescript/no-unsafe-enum-comparison": "error",
      "typescript/no-unsafe-function-type": "error",
      "import/no-cycle": "error",
      "typescript/no-deprecated": "error",
      "typescript/only-throw-error": [
        "error",
        {
          allow: [
            { from: "package", name: "Redirect", package: "@tanstack/react-router" },
            { from: "package", name: "Redirect", package: "@tanstack/router-core" },
            { from: "package", name: "NotFoundError", package: "@tanstack/react-router" },
            { from: "package", name: "NotFoundError", package: "@tanstack/router-core" },
          ],
        },
      ],
      "typescript/restrict-plus-operands": "error",
      "typescript/require-await": "error",
      "typescript/no-confusing-void-expression": "error",
      "typescript/strict-void-return": "error",
      "array-callback-return": "error",
      "no-fallthrough": "error",
      "no-self-compare": "error",
      "no-case-declarations": "error",
      "typescript/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [configImportRestriction],
          patterns: [
            effectImportRestriction,
            grabBagImportRestriction,
            postgresConnectionImportRestriction,
          ],
        },
      ],
      "typescript/consistent-type-exports": "error",
      "typescript/array-type": "error",
      "typescript/prefer-readonly": "error",
      "typescript/dot-notation": "error",
      "typescript/no-inferrable-types": "error",
      "typescript/prefer-string-starts-ends-with": "error",
      "no-duplicate-imports": "error",
      "prefer-object-has-own": "error",
      "unicorn/prefer-optional-catch-binding": "error",
      "unicorn/filename-case": ["error", { case: "kebabCase" }],
      "no-var": "error",
      "no-eq-null": "error",
      "no-console": "error",
      "unicorn/prefer-node-protocol": "error",
      "unicorn/no-array-sort": "error",
      "unicorn/no-process-exit": "error",
      "typescript/no-dynamic-delete": "error",
      "typescript/use-unknown-in-catch-callback-variable": "error",
      "import/no-commonjs": "error",
      "typescript/no-explicit-any": "warn",
      "no-useless-assignment": "error",
      "no-unreachable-loop": "error",
      "import/named": "error",
      "import/export": "error",
      "promise/no-return-in-finally": "error",
      "unicorn/no-useless-iterator-to-array": "error",
      "no-underscore-dangle": ["error", { allow: ["_tag"] }],
      "import/no-unassigned-import": ["error", { allow: ["**/*.css", "**/css-properties.ts"] }],
      "react/no-unstable-nested-components": ["error", { allowAsProps: true }],
      "react/no-array-index-key": "off",
      "jsx-a11y/prefer-tag-over-role": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-unknown-classes": "error",
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout", "typography"],
          contracts: [
            { pattern: "^CardContent$", allow: ["layout", "typography", "color", "spacing"] },
            { pattern: "^CardTitle$", allow: ["layout", "typography", "gap-*"] },
            { pattern: "^SidebarProvider$", allow: ["console-shell"] },
            { pattern: "^Sidebar$", allow: ["console-secondary"] },
            { pattern: "^SidebarHeader$", allow: ["console-secondary-header"] },
            { pattern: "^SidebarMenu$", allow: ["console-section-menu"] },
            { pattern: "^CollapsibleTrigger$", allow: ["console-navigation-group"] },
            { pattern: "^ButtonGroup$", allow: ["console-feed-filters"] },
            {
              pattern: "^Separator$",
              allow: ["console-issue-detail-rail-divider", "console-issue-detail-event-rule"],
            },
            { pattern: "^TableHead$", allow: ["console-select-column", "layout", "typography"] },
            { pattern: "^TableCell$", allow: ["console-select-column", "layout", "typography"] },
          ],
        },
      ],
    },
    overrides: [
      {
        files: ["apps/*/src/**", "packages/*/src/**", "tools/*/src/**"],
        rules: {
          "effecttsgo/yield-in-call-argument": "error",
          "watchpost/no-nested-yield": "error",
        },
      },
      {
        files: ["apps/console/**", "apps/console/src/ui/**"],
        rules: {
          ...RECOMMENDED_RULES,
          "watchpost/no-scraps-css-vars": "error",
          "watchpost/no-manual-memo": "error",
          "watchpost/form-no-validate": "error",
          "watchpost/i18n-literal-key": "error",
          "react-doctor/only-export-components": "off",
          "react-doctor/no-prevent-default": "off",
          "react-doctor/no-unstable-nested-components": "off",
          "react-doctor/no-giant-component": "off",
          "react-doctor/no-high-complexity-react-function": "off",
          "react-doctor/duplicate-jsx-subtree": "off",
          "react-hooks/rules-of-hooks": "error",
          "react-hooks/exhaustive-deps": "error",
          "react/forward-ref-uses-ref": "error",
          "react/immutability": "error",
          "react/purity": "error",
          "react/refs": "error",
          "react/set-state-in-effect": "error",
          "react/set-state-in-render": "error",
          "react/static-components": "error",
          "react/use-memo": "error",
          "react/void-use-memo": "error",
          "react/preserve-manual-memoization": "error",
          "react/incompatible-library": "error",
          "react/jsx-boolean-value": "error",
          "react/jsx-no-constructed-context-values": "off",
          "react/self-closing-comp": "error",
          "react/button-has-type": "error",
          "react/require-render-return": "error",
          "jsx-a11y/anchor-ambiguous-text": "error",
          "no-restricted-imports": ["error", consoleImportRestrictions],
        },
      },
      {
        files: ["apps/console/src/ui/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              ...consoleImportRestrictions,
              patterns: [
                ...consoleImportRestrictions.patterns,
                {
                  group: ["@/index", "@/index.*"],
                  message: "UI 内部子路径互引，不反向依赖总入口。",
                },
              ],
            },
          ],
        },
      },
      {
        files: [
          "apps/api/**",
          "apps/ops/**",
          "apps/relay/**",
          "apps/worker/**",
          "tools/**",
          "packages/**",
          "apps/*/test/**",
          "tests/**",
        ],
        env: { node: true },
        rules: {
          "effecttsgo/global-date-in-effect": "warn",
          "effecttsgo/global-json-in-effect": "warn",
          "effecttsgo/global-console-in-effect": "warn",
          "effecttsgo/global-console": "warn",
          "effecttsgo/schema-sync": "error",
          "effecttsgo/missing-concurrency-option": "error",
          "effecttsgo/nested-effect-gen-yield": "warn",
          "effecttsgo/process-env": "error",
        },
      },
      {
        files: [
          "apps/*/src/config.ts",
          "apps/*/src/config/**",
          "tools/demo/src/main.ts",
          "packages/testing/**",
          "packages/*/test/**",
          "apps/*/test/**",
          "tests/**",
        ],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                effectImportRestriction,
                grabBagImportRestriction,
                postgresConnectionImportRestriction,
              ],
            },
          ],
        },
      },
      {
        files: ["packages/*/test/**", "apps/*/test/**", "tests/**"],
        rules: {
          "effecttsgo/global-date-in-effect": "off",
          "effecttsgo/global-json-in-effect": "off",
          "effecttsgo/nested-effect-gen-yield": "off",
        },
      },
      {
        files: ["packages/*/test/**", "apps/*/test/**", "tests/**"],
        rules: {
          "no-restricted-properties": [
            "error",
            nullishOrRestriction,
            {
              object: "vi",
              property: "mock",
              message: "测试直连真实依赖，不 Mock 数据库与 Drizzle。",
            },
            {
              object: "vi",
              property: "doMock",
              message: "测试直连真实依赖，不 Mock 数据库与 Drizzle。",
            },
          ],
        },
      },
      {
        files: ["tests/fuzz/**"],
        rules: {
          "no-await-in-loop": "off",
          "unicorn/require-post-message-target-origin": "off",
        },
      },
      {
        files: ["packages/contract/src/**"],
        rules: {
          "no-restricted-imports": ["error", browserImportRestrictions],
          "watchpost/single-http-security": "error",
        },
      },
      {
        files: ["packages/*/src/**"],
        rules: {
          "no-restricted-properties": [
            "error",
            nullishOrRestriction,
            {
              object: "Effect",
              property: "orDie",
              message: "领域包保持 typed error，禁止把启动/CLI 的 orDie 惯例外溢到包内。",
            },
            {
              object: "Layer",
              property: "orDie",
              message: "领域包保持 typed error，禁止把启动/CLI 的 orDie 惯例外溢到包内。",
            },
          ],
        },
      },
      {
        files: ["packages/postgres/src/**"],
        rules: {
          "no-restricted-properties": ["error", nullishOrRestriction],
        },
      },
      {
        files: ["packages/testing/src/**"],
        rules: {
          "no-restricted-properties": [
            "error",
            nullishOrRestriction,
            {
              object: "Effect",
              property: "sleep",
              message:
                "测试基础设施等待用真实计时，禁止 Effect.sleep（clock: test 下会挂虚拟时间）。",
            },
          ],
        },
      },
      {
        files: [
          "apps/api/src/sentry/releases-wire.ts",
          "packages/identity/src/session/identity.ts",
        ],
        rules: {
          "no-restricted-properties": "off",
        },
      },
      {
        files: ["packages/runtime/src/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [{ name: "node:fs", message: "运行时代码使用 FileSystem 服务。" }, "fs"],
              patterns: [
                effectImportRestriction,
                grabBagImportRestriction,
                postgresConnectionImportRestriction,
              ],
            },
          ],
        },
      },
      {
        files: [
          "packages/events/src/**",
          "packages/search/src/**",
          "packages/wire/src/**",
          "packages/failure/src/**",
          "packages/envelope/src/**",
        ],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [configImportRestriction],
              patterns: [
                effectImportRestriction,
                grabBagImportRestriction,
                purePackageImportRestriction,
              ],
            },
          ],
        },
      },
      {
        files: ["packages/postgres/src/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [configImportRestriction],
              patterns: [effectImportRestriction, grabBagImportRestriction],
            },
          ],
        },
      },
      {
        files: ["apps/ops/src/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [configImportRestriction],
              patterns: [
                effectImportRestriction,
                grabBagImportRestriction,
                postgresConnectionImportRestriction,
                {
                  group: ["drizzle-orm", "drizzle-orm/*", "effect/sql", "effect/sql/*"],
                  message: "ops 入口不写 SQL，领域操作归领域包。",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["packages/contract/src/problem.ts"],
        rules: {
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
      {
        files: ["apps/ops/**"],
        rules: {
          "effecttsgo/strict-effect-provide": "off",
        },
      },
      {
        files: [
          "apps/console/src/auth/**/*.tsx",
          "apps/console/src/domains/**/*.tsx",
          "apps/console/src/layout/**/*.tsx",
          "apps/console/src/shared/**/*.tsx",
        ],
        rules: {
          "unicorn/filename-case": ["error", { case: "pascalCase" }],
        },
      },
      {
        files: ["apps/console/src/routes/**"],
        rules: {
          "unicorn/filename-case": "off",
        },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
    tasks: {
      check: {
        command: "vp check --deny-warnings --continue-on-error",
        cache: {
          input: [{ auto: true }, "!.fallow/**", "!test-results/**", "!coverage/**"],
          output: [],
        },
      },
      stylelint: {
        command: 'stylelint "apps/console/src/ui/**/*.css" "apps/console/src/**/*.css"',
        cache: {
          input: [{ auto: true }, "!apps/console/dist/**"],
          output: [],
        },
      },
      "fallow:check": {
        command: [
          "fallow dead-code --type-aware",
          "fallow dupes",
          "fallow health --score --min-score 85",
          "fallow architecture",
          "fallow flags",
        ],
        cache: {
          input: [
            { auto: true },
            "!.fallow/**",
            "!apps/console/dist/**",
            "!test-results/**",
            "!coverage/**",
          ],
          output: [],
        },
      },
      "i18n:check": {
        command: "x18n check --max-warnings 0",
        cache: {
          input: [{ auto: true }, "!apps/console/dist/**", "!.fallow/**"],
          output: [],
        },
      },
      "db:check": {
        command: "drizzle-kit check",
        cache: {
          output: [],
        },
      },
      "spec:check": {
        command: [
          "tla -cleanup -noGenerateSpecTE specs/LeaseQueue.tla",
          "tla -cleanup -noGenerateSpecTE specs/ActionLogCursor.tla",
        ],
        cache: {
          input: ["specs/*.tla", "specs/*.cfg"],
          output: [],
        },
      },
      fuzz: {
        command: "node tests/fuzz/cli.ts --duration 15",
        cache: false,
      },
      demo: {
        command: "node tools/demo/src/main.ts",
        cache: false,
      },
      "fuzz:smoke": {
        command: "node tests/fuzz/cli.ts --smoke",
        cache: false,
      },
      "fuzz:artifacts": {
        command: "node tests/fuzz/cli.ts --target artifacts-zip --duration 15",
        cache: false,
      },
      "fuzz:symbolication": {
        command: "node tests/fuzz/cli.ts --target symbolication --duration 15",
        cache: false,
      },
      "fuzz:scrub": {
        command: "node tests/fuzz/cli.ts --target scrub --duration 15",
        cache: false,
      },
      "fuzz:relay": {
        command: "node tests/fuzz/cli.ts --target relay-envelope --duration 15",
        cache: false,
      },
      mutation: {
        command: "fallow mutation --all --time-budget 5m --allow-dirty",
        cache: false,
      },
      "mutation:changed": {
        command: "fallow mutation --allow-dirty",
        cache: false,
      },
      test: {
        command: "vp test",
        cache: {
          env: ["TEST_DATABASE_URL"],
          input: [{ auto: true }, "!.fallow/**", "!.vitest/**", "!test-results/**", "!coverage/**"],
          output: [],
        },
      },
      "test:unit": {
        command: `vp test --project unit${changedTestArgs}`,
        cache: {
          env: ["WATCHPOST_TEST_BASE"],
          input: [
            { auto: true },
            "!.fallow/**",
            "!.vitest/**",
            "!test-results/**",
            "!coverage/**",
            "!tests/e2e/**",
            "!tests/integration/**",
            "!tests/fuzz/**",
            "!docs/**",
            "!specs/**",
            "!apps/console/test/**/*.browser.test.tsx",
          ],
          output: [],
        },
      },
      "test:integration": {
        command: `vp test --project integration --maxWorkers 6${changedTestArgs}`,
        cache: {
          env: ["TEST_DATABASE_URL", "WATCHPOST_TEST_BASE"],
          input: [
            { auto: true },
            "!.fallow/**",
            "!.vitest/**",
            "!test-results/**",
            "!coverage/**",
            "!tests/e2e/**",
            "!tests/fuzz/**",
            "!docs/**",
            "!specs/**",
            "!apps/console/**",
          ],
          output: [],
        },
      },
      "test:browser": {
        command: "vp test --project browser",
        cache: {
          input: [
            { auto: true },
            "!.fallow/**",
            "!.vitest/**",
            "!test-results/**",
            "!coverage/**",
            "!tests/**",
            "!docs/**",
            "!specs/**",
            "!drizzle/**",
            "!apps/api/**",
            "!apps/relay/**",
            "!apps/worker/**",
            "!apps/ops/**",
            "!tools/demo/**",
          ],
          output: [],
        },
      },
      "test:e2e": {
        command: "playwright test",
        cache: {
          env: ["TEST_DATABASE_URL"],
          input: [
            { auto: true },
            "!.fallow/**",
            "!.vitest/**",
            "!test-results/**",
            "!playwright-report/**",
            "!node_modules/.cache/watchpost-e2e-console/**",
            "!tests/integration/**",
            "!tests/fuzz/**",
            "!docs/**",
            "!specs/**",
          ],
          output: [],
        },
      },
      "ci:lint": {
        command: "node -e ''",
        dependsOn: [
          "check",
          "stylelint",
          "fallow:check",
          "i18n:check",
          "db:check",
          "spec:check",
          "console#build",
        ],
        cache: false,
      },
      "ci:test": {
        command: "node -e ''",
        dependsOn: ["test:unit", "test:integration"],
        cache: false,
      },
    },
  },
  test: {
    passWithNoTests: true,
    allowOnly: !isCi,
    reporters: isCi ? ["default", "github-actions"] : ["default"],
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      "**/tsconfig*.json",
      "**/pnpm-lock.yaml",
      "**/pnpm-workspace.yaml",
      "**/.github/workflows/**",
      "**/drizzle/**",
      "**/tests/fixtures/**",
      "**/packages/testing/src/**",
    ],
    coverage: {
      provider: "v8",
      include: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.ts"],
      exclude: [
        "apps/console/src/ui/components/ui/**",
        "apps/console/src/routeTree.gen.ts",
        "packages/testing/**",
        "**/*.d.ts",
      ],
      reporter: ["text", "lcov", "json-summary"],
    },
    projects: [
      "./apps/console/vitest.config.ts",
      {
        resolve: {
          alias: {
            "@": resolve(import.meta.dirname, "./apps/console/src/ui"),
          },
        },
        test: {
          name: "unit",
          environment: "node",
          isolate: false,
          setupFiles: ["./packages/testing/src/setup.ts"],
          include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
          exclude: ["**/*.integration.test.ts"],
        },
      },
      {
        test: {
          name: "integration",
          environment: "node",
          isolate: false,
          setupFiles: ["./packages/testing/src/setup.ts"],
          include: [
            "packages/*/test/**/*.integration.test.ts",
            "apps/*/test/**/*.integration.test.ts",
            "tests/integration/**/*.test.ts",
          ],
          globalSetup: ["./packages/testing/src/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
})
