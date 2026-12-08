import { useState } from "react"

import preview from "../../../../.storybook/preview.tsx"
import type { SearchFilterKeySection, SearchToken } from "./query.ts"
import { SearchBar } from "./search-bar.tsx"

const filterKeySections: SearchFilterKeySection[] = [
  {
    label: "Issue",
    keys: [
      {
        key: "is",
        values: [
          {
            value: "unresolved",
            description: "仍在发生且需要处理的问题",
          },
          { value: "resolved", description: "已标记为解决的问题" },
          { value: "ignored", description: "已归档的问题" },
        ],
      },
      {
        key: "level",
        values: ["fatal", "error", "warning", "info", "debug"].map((value) => ({ value })),
      },
    ],
  },
]

const labels = {
  clearAll: "清除搜索条件",
  loading: "加载中…",
  removeToken: (token: SearchToken) =>
    token.type === "filter" ? `移除筛选 ${token.key}:${token.value}` : `移除文本 ${token.value}`,
}

function SearchBarDemo() {
  const [value, setValue] = useState("is:unresolved checkout")
  return (
    <div className="flex flex-col gap-4">
      <SearchBar
        ariaLabel="搜索 Issue"
        placeholder="搜索 Issue"
        value={value}
        onChange={setValue}
        filterKeySections={filterKeySections}
        labels={labels}
      />
      <p className="text-sm text-muted-foreground">当前查询: {value || "（空）"}</p>
    </div>
  )
}

function FreeTextDemo() {
  const [value, setValue] = useState("")
  return (
    <SearchBar
      ariaLabel="搜索文本"
      placeholder="输入文本后回车"
      value={value}
      onChange={setValue}
      labels={labels}
    />
  )
}

function RecentSearchesDemo() {
  const [value, setValue] = useState("")
  const [recentQueries, setRecentQueries] = useState([
    "is:unresolved level:error",
    "checkout timeout",
  ])
  return (
    <div className="flex flex-col gap-4">
      <SearchBar
        ariaLabel="搜索 Issue"
        placeholder="搜索 Issue"
        value={value}
        onChange={setValue}
        filterKeySections={filterKeySections}
        recentQueries={recentQueries}
        recentLabel="最近搜索"
        onSubmitQuery={(query) => {
          setRecentQueries((current) =>
            [query, ...current.filter((item) => item !== query)].slice(0, 10),
          )
        }}
        labels={labels}
      />
      <p className="text-sm text-muted-foreground">当前查询: {value || "（空）"}</p>
    </div>
  )
}

function AsyncValuesDemo() {
  const [value, setValue] = useState("")
  return (
    <div className="flex flex-col gap-4">
      <SearchBar
        ariaLabel="搜索 Issue"
        placeholder="搜索 Issue"
        value={value}
        onChange={setValue}
        filterKeySections={[
          {
            keys: [
              {
                key: "environment",
                getValues: async (search) => {
                  await new Promise<void>((resolve) => {
                    setTimeout(resolve, 500)
                  })
                  return [
                    { value: "production", count: 128 },
                    { value: "staging", count: 32 },
                    { value: "development", count: 7 },
                  ].filter((option) => option.value.includes(search))
                },
              },
            ],
          },
        ]}
        labels={labels}
      />
      <p className="text-sm text-muted-foreground">当前查询: {value || "（空）"}</p>
    </div>
  )
}

const meta = preview.meta({
  render: () => <SearchBarDemo />,
})

export const Default = meta.story({})

export const RecentSearches = meta.story({
  render: () => <RecentSearchesDemo />,
})

export const AsyncValues = meta.story({
  render: () => <AsyncValuesDemo />,
})

export const FreeText = meta.story({
  render: () => <FreeTextDemo />,
})

export const InvalidToken = meta.story({
  render: () => (
    <SearchBar
      ariaLabel="搜索 Issue"
      placeholder="搜索 Issue"
      value="is:unknown unknown:key"
      onChange={() => undefined}
      filterKeySections={filterKeySections}
      labels={labels}
    />
  ),
})

export default meta
