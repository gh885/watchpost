# symbolication

- 不做独立 symbolicator 服务，不做 release + url 兜底，后传产物不做读时懒算。
- 符号化必须在归一化改写 `project_root` 之前执行，否则 `code_file` 匹配失效。
- 列号 SDK 从 1 起、sourcemap 从 0 起，查询减 1、写回加 1。
