# failure

失败词汇本身，没有存储、Effect 服务和业务规则。9 个客户端可见的失败类同时承担三种编码：对外 problem（`HttpApiError.Problem`，`type`/状态码/英文 `title` 随类走）、队列重试依据（`code`）、`last_error` 记录（`FailureSchema`）。词汇包因此认识 HTTP 状态，这是「错误即对外契约」的定价。

失败值不带 `cause`：`cause` 是事件属性，在适配层的折口（`@watchpost/postgres` 的 `atDatabase`/`atDecode`）随 `Cause` 进日志。problem 的扩展字段会被序列化，也不能放驱动原文。中文文案由产生处写进 `detail`/`reason`，不写进 `title`。

实现故障不进词汇表：数据库与解码异常是适配层的 `DatabaseFault`，租约丢失是队列方法的 `false` 返回值。只有客户端能感知的种类才配 `code`；新增种类时同时改类、`FAILURE_CODE_VALUES` 与 `FAILURE_FACTORIES`，三张表由 `Record<FailureCode, …>` 兜住穷尽性。

transience 与重试退避属于消费方（worker），不在这里。`Duplicate` 是处理结果，用独立错误类型表达，不进失败码。
