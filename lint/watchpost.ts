import { definePlugin, defineRule, type ESTree, type Ranged } from "vite-plus/lint/plugins"

const ALLOWED_DIRECTIVE_PREFIXES = [
  "/ <reference",
  "x18n-ignore",
  "@effect-expect-leaking",
  "fallow-ignore-next-line",
  "eslint-disable-next-line react/incompatible-library",
]

const normalizeComment = (value: string): string => value.replace(/^\*+\s*/u, "").trim()

const isAllowedDirective = (value: string): boolean =>
  ALLOWED_DIRECTIVE_PREFIXES.some((prefix) => value.startsWith(prefix))

const noComments = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      noComments: "源码不写注释，用命名、类型和文档表达意图。",
    },
  },
  create(context) {
    return {
      Program(node) {
        for (const comment of node.comments) {
          if (isAllowedDirective(normalizeComment(comment.value))) continue
          context.report({ node: comment, messageId: "noComments" })
        }
      },
    }
  },
})

const noConditionalSpread = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      conditional: "不要在展开运算符中写条件分支，先确定数据或直接传递属性。",
    },
  },
  create(context) {
    const check = (node: ESTree.Expression) => {
      if (
        node.type === "ConditionalExpression" ||
        (node.type === "LogicalExpression" && node.operator !== "??")
      ) {
        context.report({ node, messageId: "conditional" })
      }
    }
    return {
      SpreadElement(node) {
        check(node.argument)
      },
      JSXSpreadAttribute(node) {
        check(node.argument)
      },
    }
  },
})

const noNestedYield = defineRule({
  meta: {
    type: "suggestion",
    messages: { nested: "不要嵌套 yield*，先在当前作用域取出依赖或中间结果。" },
  },
  create(context) {
    return {
      YieldExpression(node) {
        if (!node.delegate) return
        for (let parent = node.parent; parent.type !== "Program"; parent = parent.parent) {
          if (
            parent.type === "FunctionExpression" ||
            parent.type === "FunctionDeclaration" ||
            parent.type === "ArrowFunctionExpression"
          )
            return
          if (parent.type === "YieldExpression") {
            context.report({ node, messageId: "nested" })
            return
          }
        }
      },
    }
  },
})

const noScrapsCssVars = defineRule({
  meta: {
    type: "problem",
    messages: {
      noScrapsCssVars:
        "TSX 与应用层禁止直引 --scraps-*，尺寸与形状用 size/variant，颜色归组件皮肤。",
    },
  },
  create(context) {
    const check = (node: Ranged, value: string) => {
      if (value.includes("--scraps-")) context.report({ node, messageId: "noScrapsCssVars" })
    }
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value)
      },
      TemplateElement(node) {
        check(node, node.value.raw)
      },
      JSXText(node) {
        check(node, node.value)
      },
    }
  },
})

const formNoValidate = defineRule({
  meta: {
    type: "problem",
    messages: {
      missingNoValidate: "表单必须声明 noValidate，校验错误统一交 FieldError 渲染。",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "form") return
        const hasNoValidate = node.attributes.some(
          (attr) =>
            attr.type === "JSXAttribute" &&
            attr.name.type === "JSXIdentifier" &&
            attr.name.name === "noValidate",
        )
        if (!hasNoValidate) context.report({ node, messageId: "missingNoValidate" })
      },
    }
  },
})

const i18nLiteralKey = defineRule({
  meta: {
    type: "problem",
    messages: {
      nonLiteralKey: "翻译 key 必须为完整字符串字面量，禁止动态拼接或传变量。",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "Identifier") return
        if (node.callee.name !== "t" && node.callee.name !== "tc") return
        const first = node.arguments[0]
        const isStaticString =
          first !== undefined &&
          ((first.type === "Literal" && typeof first.value === "string") ||
            (first.type === "TemplateLiteral" && first.expressions.length === 0))
        if (!isStaticString) context.report({ node: first ?? node, messageId: "nonLiteralKey" })
      },
    }
  },
})

const singleHttpSecurity = defineRule({
  meta: {
    type: "problem",
    messages: {
      multipleSecurity: "禁止声明多套 HttpApiSecurity，避免 fallback 把已认证的 403 覆盖为 401。",
    },
  },
  create(context) {
    return {
      Property(node) {
        if (node.key.type !== "Identifier" || node.key.name !== "security") return
        if (node.value.type !== "ObjectExpression") return
        if (node.value.properties.length > 1) {
          context.report({ node: node.value, messageId: "multipleSecurity" })
        }
      },
    }
  },
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const isOptionReference = (node: unknown): boolean => {
  if (!isRecord(node) || node.type !== "TSTypeReference") return false
  const typeName = node.typeName
  if (!isRecord(typeName)) return false
  if (typeName.type === "Identifier") return typeName.name === "Option"
  if (typeName.type === "TSQualifiedName") {
    return (
      isRecord(typeName.left) &&
      isRecord(typeName.right) &&
      typeName.left.name === "Option" &&
      typeName.right.name === "Option"
    )
  }
  return false
}

const isAbsenceKeyword = (node: unknown): boolean =>
  isRecord(node) && (node.type === "TSUndefinedKeyword" || node.type === "TSNullKeyword")

const noDoubleAbsence = defineRule({
  meta: {
    type: "problem",
    messages: {
      union:
        "Option 不得与 undefined/null 并存；在边界用 Option.fromUndefinedOr / Option.fromNullOr 一次转换。",
      optionalOption:
        "可选属性不直接携带 Option；改用必填 Option.Option 或显式三态 Option.Option<Option.Option<T>>。",
    },
  },
  create(context) {
    return {
      TSUnionType(node) {
        const hasOption = node.types.some(isOptionReference)
        const hasAbsence = node.types.some(isAbsenceKeyword)
        if (hasOption && hasAbsence) context.report({ node, messageId: "union" })
      },
      TSPropertySignature(node) {
        if (node.optional && isOptionReference(node.typeAnnotation?.typeAnnotation)) {
          context.report({ node, messageId: "optionalOption" })
        }
      },
    }
  },
})

const MANUAL_MEMO_APIS = new Set(["memo", "useMemo", "useCallback"])

const noManualMemo = defineRule({
  meta: {
    type: "problem",
    messages: {
      noManualMemo: "React Compiler 已开启，不手写 memo/useMemo/useCallback。",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "react") return
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue
          const importedName =
            specifier.imported.type === "Identifier"
              ? specifier.imported.name
              : specifier.imported.value
          if (MANUAL_MEMO_APIS.has(importedName)) {
            context.report({ node: specifier, messageId: "noManualMemo" })
          }
        }
      },
      MemberExpression(node) {
        if (node.computed || node.object.type !== "Identifier" || node.object.name !== "React") {
          return
        }
        if (node.property.type === "Identifier" && MANUAL_MEMO_APIS.has(node.property.name)) {
          context.report({ node, messageId: "noManualMemo" })
        }
      },
    }
  },
})

const PACKAGE_SOURCE = /[/\\]packages[/\\][^/\\]+[/\\]src[/\\]/
const RETIRED_PACKAGE_FILES = new Set([
  "service.ts",
  "postgres.ts",
  "tables.ts",
  "shared.ts",
  "layer.ts",
])
const STORAGE_IMPORT = /^(?:drizzle-orm|@watchpost\/[^/]+\/db$)|[/\\]schema\.ts$/
const SERVICE_FILE = /-(?:store|notifier)\.ts$/

const basenameOf = (filename: string): string => /[^/\\]+$/.exec(filename)?.[0] ?? ""

const importedNameOf = (specifier: { imported: { type: string; name?: string; value?: string } }) =>
  specifier.imported.type === "Identifier" ? specifier.imported.name : specifier.imported.value

const packageLayout = defineRule({
  meta: {
    type: "problem",
    messages: {
      retiredFile:
        "包内不再有接口壳、postgres/tables/shared/layer 文件或 db/ 目录：聚合只保留 model.ts、schema.ts、按服务命名的文件与能力文件，出口为 index.ts 与 db.ts。",
    },
  },
  create(context) {
    return {
      Program(node) {
        if (!inPackageSource(context.filename)) return
        const retired =
          RETIRED_PACKAGE_FILES.has(basenameOf(context.filename)) ||
          /[\\/]db[\\/]/.test(context.filename)
        if (retired) context.report({ node, messageId: "retiredFile" })
      },
    }
  },
})

const modelLeaf = defineRule({
  meta: {
    type: "problem",
    messages: {
      storageImport: "model.ts 是纯领域定义，不得依赖 drizzle-orm、schema.ts 或 @watchpost/*/db。",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (!inPackageSource(context.filename) || basenameOf(context.filename) !== "model.ts")
          return
        if (STORAGE_IMPORT.test(node.source.value)) {
          context.report({ node, messageId: "storageImport" })
        }
      },
    }
  },
})

const schemaLeaf = defineRule({
  meta: {
    type: "problem",
    messages: {
      serviceImport: "schema.ts 是 Drizzle 表定义叶子，不得导入 Context/Layer 或服务文件。",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (!inPackageSource(context.filename) || basenameOf(context.filename) !== "schema.ts")
          return
        const source = node.source.value
        const fromEffect = source === "effect"
        const importsService =
          SERVICE_FILE.test(source) ||
          (fromEffect &&
            node.specifiers.some(
              (specifier) =>
                specifier.type === "ImportSpecifier" &&
                (importedNameOf(specifier) === "Context" || importedNameOf(specifier) === "Layer"),
            ))
        if (importsService) context.report({ node, messageId: "serviceImport" })
      },
    }
  },
})

const inPackageSource = (filename: string): boolean => PACKAGE_SOURCE.test(filename)

export default definePlugin({
  meta: { name: "watchpost" },
  rules: {
    "no-comments": noComments,
    "no-conditional-spread": noConditionalSpread,
    "no-nested-yield": noNestedYield,
    "no-double-absence": noDoubleAbsence,
    "no-scraps-css-vars": noScrapsCssVars,
    "no-manual-memo": noManualMemo,
    "form-no-validate": formNoValidate,
    "i18n-literal-key": i18nLiteralKey,
    "single-http-security": singleHttpSecurity,
    "package-layout": packageLayout,
    "model-leaf": modelLeaf,
    "schema-leaf": schemaLeaf,
  },
})
