# packages/envelope

坏字段只丢该字段，不带坏整个事件；没有 `event` item 返回 `Option.none()`，解不出来抛 `UnreadableEvent`。
帧同时缺少 `filename` 和 `abs_path`、异常值同时缺少 `type` 和 `value` 时整项丢弃，因为这样的项既不能归组也不能展示。
协议字段在 Schema 边界校验，非法可选字段丢弃；数组只丢非法项，保留其余有效项。
解析失败只给 `code` 与 `offset`，用户可见文案只在 relay。
