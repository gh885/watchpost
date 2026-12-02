# packages/envelope

坏字段只丢该字段，不带坏整个事件；没有 `event` item 返回 `Option.none()`，解不出来抛 `UnreadableEvent`。
解析失败只给 `code` 与 `offset`，用户可见文案只在 relay。
