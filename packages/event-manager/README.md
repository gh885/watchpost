# event-manager

`EventManager.save` 编排归一化、描述、归组与保存，返回 stored/duplicate。依赖通过 Effect Layer 注入，基础设施失败保留在错误通道；接收时间与配置由调用方提供。
