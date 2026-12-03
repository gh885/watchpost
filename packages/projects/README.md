# projects

创建项目与凭据：

```bash
vp run projects#provision 1 --project-root /srv/app
```

输出 projectId、publicKey 和一次性显示的 token。publicKey 用于 SDK DSN，token 用于 API Bearer 授权；重复创建失败，不覆盖已有配置。

修改处理配置并递增修订号：

```bash
vp run projects#configure 1 --project-root /srv/app
```

修订号随事件快照落库，只影响新接收任务，重试不替换已固化的配置。项目与凭据可独立禁用。
