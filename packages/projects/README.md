# projects

```bash
vp run ops#provision-project 1 --organization <organizationId> --slug demo-project --teams <teamId>
vp run ops#configure-project 1 --project-root /srv/app --event-quota 5000
```

组织与 team 由 [identity](../identity/README.md) 创建；条目与参数以命令 `--help` 为准。语义见 [AGENTS.md](AGENTS.md)。
