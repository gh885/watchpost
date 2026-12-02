# packages/interfaces

字段只在有明确消费场景时加：列表标题、归组依据、环境与版本过滤、trace 关联。内部派生概念（`group_id`、`first_seen`、处理标志位）不属于这里。
`ProjectEvent` 包一层 `project_id` 是为了带上路由归属，它不属于事件本体。
