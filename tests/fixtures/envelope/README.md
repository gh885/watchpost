# Envelope 语料

- `*.envelope`：真实 SDK 捕获的字节级回归语料，改动须保持线上格式。
- `formats/*.json`：供查阅的解码格式参考（测试不依赖）；JSON 载荷已重新格式化，省略与格式化冲突的 `length` 头，附件与回放录制保留原始 `length`。参考源：`https://develop.sentry.dev/sdk/...` 与 `D:\Code\source\sentry\src\sentry\data\samples`。
