import { definePlugin, defineRule, type Ranged } from "vite-plus/lint/plugins"

const ALLOWED_DIRECTIVE_PREFIXES = [
  "/ <reference",
  "x18n-ignore",
  "@effect-expect-leaking",
  "fallow-ignore-next-line",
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

export default definePlugin({
  meta: { name: "watchpost" },
  rules: {
    "no-comments": noComments,
    "no-scraps-css-vars": noScrapsCssVars,
  },
})
