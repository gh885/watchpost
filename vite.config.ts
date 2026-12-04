import { recommended } from "@effect/tsgo/oxlint-presets"
import { defineConfig } from "vite-plus"

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    semi: false,
    ignorePatterns: [
      "packages/ui/storybook-static/**",
      "packages/ui/src/components/ui/**",
      "!packages/ui/src/components/ui/*.stories.tsx",
      "apps/console/src/routeTree.gen.ts",
    ],
  },
  lint: {
    ignorePatterns: [
      "packages/ui/storybook-static/**",
      "packages/ui/src/components/ui/**",
      "!packages/ui/src/components/ui/*.stories.tsx",
      "apps/console/src/routeTree.gen.ts",
    ],
    extends: [recommended],
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "shadcn", specifier: "@shadcn/lint" },
    ],
    rules: {
      "effecttsgo/unstable-api-usage": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
      "react-hooks/rules-of-hooks": "error",
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-unknown-classes": "error",
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout", "typography", "color"],
          contracts: [
            { pattern: "^CardContent$", allow: ["layout", "typography", "color", "spacing"] },
          ],
        },
      ],
    },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
  test: {
    passWithNoTests: true,
  },
})
