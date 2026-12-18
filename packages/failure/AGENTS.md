# failure

失败词汇本身，无存储与服务。9 个客户端可见失败类同时承担三种编码：对外 problem（`type`/状态码/英文 `title` 随类走）、队列重试依据（`code`）与 `last_error`（`FailureSchema`）；词汇包认识 HTTP 状态是「错误即对外契约」的定价。失败值不带 `cause`，`cause` 在 `atDatabase`/`atDecode` 随 `Cause` 进日志；中文文案由产生处写 `detail`/`reason`，不写 `title`。

实现故障不进词汇表：数据库与解码异常是适配层折口，租约丢失是队列方法的 `false` 返回值。只有客户端能感知的种类才配 `code`；新增时同时改类、`FAILURE_CODE_VALUES` 与 `FAILURE_FACTORIES`，由 `Record<FailureCode, …>` 兜穷尽性。transience 与退避属于 worker；`Duplicate` 是处理结果，用独立错误类型，不进失败码。
