import { defineConfig } from "@x18n/core"

export default defineConfig({
  keySeparator: false,
  resources: [{ pattern: "src/locales/{locale}/{namespace}.json" }],
  namespace: { default: "app" },
  usage: { calls: [{ callee: "pageHead", key: 0 }] },
  extract: {
    ignoreCallees: ["cn", "cva"],
    ignoreByFile: {
      "src/ui/components/ui/**": ["/.*/"],
      "src/domains/monitors/snippets.ts": ["/.*/"],
    },
  },
  write: { sort: "binary" },
  checks: { "hard-string": "warning", glossary: "warning" },
  glossary: [
    {
      term: "Issue",
      translations: { "en-US": "Issue" },
      forms: { "zh-Hans-CN": ["Issues"], "en-US": ["Issues"] },
    },
    {
      term: "事件",
      translations: { "en-US": "Event" },
      forms: { "en-US": ["Events"] },
    },
    {
      term: "Release",
      translations: { "en-US": "Release" },
      forms: { "en-US": ["releases"] },
    },
    {
      term: "环境",
      translations: { "en-US": "Environment" },
      forms: { "en-US": ["environments", "Envs"] },
    },
    { term: "凭据", translations: { "en-US": "Credentials" } },
    { term: "静默", translations: { "en-US": "Snooze" } },
  ],
})
