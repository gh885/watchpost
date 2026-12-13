# model

只放跨领域冻结词汇：行 ID、游标分页、搜索词法、失败码。没有存储、Effect 服务和业务规则。

客户端可见的失败类同时是 problem 声明（`HttpApiError.Problem`）：`type`、状态码、英文 `title` 随类走，所以词汇包认识 HTTP 状态，这是「错误就是对外契约」的代价。中文文案不写在这里，由产生处的 `detail`/`reason` 给。内部种类（`LeaseLost`、`SqlError`）不是 problem，只做进程内失败。`cause` 不在 schema 里（扩展字段会被序列化），只能经 `unavailable(cause)`/`corrupt(cause)` 附加且只接真实异常，没有通用 hook；上下文不进 `cause`。

实体 ID 归所属领域，这里只保留游标用的 `RowId`。

失败码是跨包唯一词汇表：新增只在 `failure.ts` 加；包内子集用 `failureCodeSchema([...])` 定义，由泛型约束绑定主表，不新增局部词汇。transience 与重试退避属于消费方（worker），不在这里。

`Duplicate` 是处理结果，用独立错误类型表达，不进失败码。
