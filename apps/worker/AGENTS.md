# worker

重试只看 interfaces 的 transience，不在此维护失败码名单；未知 typed 错误与次数耗尽都折叠为 `Defect`，属运维关注，不算瞬时错误。

租约超时固定为租约的 80%（代码常量），轮询间隔与退避上限来自环境配置。

payload 解码在 ingest 适配器完成，consumer 只处理已解码事件，不对 `unknown` 再做一次解码。
