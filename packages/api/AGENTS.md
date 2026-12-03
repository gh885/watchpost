# api

HTTP 契约只描述形状与错误，不实现授权与存储。分组与中间件不依赖 `apps`，供控制台通过 `HttpApiClient` 复用。

`projectId`、`issueId`、`eventId` 使用 interfaces 的 brand 类型；路径参数即身份来源，不额外声明字符串版本。

错误响应是 RFC 9457：`type` 是客户端判别依据，不额外加 `code` 扩展；`detail` 集中在 problem 模块，实例文案可在边界覆盖。`context` 必须可公开，禁止放驱动或异常原文。

`PROBLEMS_BY_CODE` 与 `PROBLEM_DETAIL` 都是 `FailureCode` 的全量 Record，新增失败码必须在此同时落 problem 与文案。
