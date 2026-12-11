# projects

创建项目与 SDK 采集 key：

```bash
vp run ops#provision-project 1 --organization <organizationId> --slug demo-project --teams <teamId>
```

项目 ID 用整数是为了兼容 Sentry SDK 的 DSN 路径，不要改成 UUID。项目必须至少属于一个 team，否则无人能读；组织与 team 由 [identity](../identity/README.md) 创建。

修改处理配置并递增修订号：

```bash
vp run ops#configure-project 1 --project-root /srv/app
```

修订号随事件快照落库，只影响新接收任务，重试不替换已固化的配置。
