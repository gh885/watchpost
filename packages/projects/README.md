# projects

创建项目与 SDK 采集 key：

```bash
vp run projects#provision 1 --organization <organizationId> --slug demo-project --teams <teamId>
```

输出 projectId 与 publicKey，DSN 为 `http://<publicKey>@localhost:4400/1`。项目 ID 使用数字以兼容 Sentry SDK；多个团队 ID 用逗号分隔。组织与团队由 [identity](../identity/README.md) 创建，API token 也由其签发。重复创建失败。

修改处理配置并递增修订号：

```bash
vp run projects#configure 1 --project-root /srv/app
```

修订号随事件快照落库，只影响新接收任务，重试不替换已固化的配置。项目与凭据可独立禁用。
