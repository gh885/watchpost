# packages/eventtypes

从内部 `Event` 派生列表展示用的标题与位置，只依赖 `interfaces`。

- 纯函数，不返回 `Effect`，没有 `effect` 依赖：标题不会失败，消费者在 `Effect.gen` 里直接调用。
- 不知道 Issue、Group、存储的存在；合并与归组不在这里。
- 链式异常取 `values` 最后一条（最外层）做标题；根因只在详情页出现。
- 位置取该异常值的最后一个 `in_app` 帧，没有则取最后一帧。未知函数名由 `ingest` 归一，这里不再判断。
- 标题取 `formatted`，没有则回落到 `template`；渲染由 `ingest` 负责。
- 任何类型都必须给出标题，`registry` 负责保底。
