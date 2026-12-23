# search

- 仅承载浏览器安全的搜索语法解析、表达式 AST 与事件搜索定义，不依赖存储实现或领域服务。
- Issue 专有字段值校验留在 `@watchpost/issues`，共享键表以本包 `ISSUE_SEARCH_KEY_KIND_BY_NAME` 为唯一来源。
