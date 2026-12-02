# apps/relay

入口只做协议适配与装配：不在 handler 里加工事件，归组、合并、落库属于 consumer。
错误即响应：错误类是 `Schema.TaggedError` 加 `httpApiStatus` 标注，文案在抛出点，不另设映射层。envelope 端点用 `handleRaw` 读原始请求体，`content-type` 不参与判定。
