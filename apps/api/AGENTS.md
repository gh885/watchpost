# apps/api

只做读：把库里的原始事件变成前端能直接用的形状。标题与位置在响应边界用 `eventtypes` 派生，库里仍然不存。

- 没有 Issue 概念，返回的是事件流；归组属于后续的 grouping。
- `limit` 只有上限，不做分页。
- 错误即响应，与 relay 一致：错误类带 `httpApiStatus`，文案在抛出点。
- 还没做鉴权与项目存在性校验，任何 `projectId` 都返回空列表。
