# Source Maps 与符号化

压缩后的栈帧只有 `index-8f3c1a.js:1:48213`，读不出位置。符号化把帧还原成 `src/cart/checkout.ts:87:13`、`calculateShipping`，并带出源码上下文。首期只做 debug id 匹配，不做 release + url 兜底。

## Sentry 的做法

链路顺序在 `tasks/store.py`：`preprocess_event`（归一化，备份未处理载荷）→ `symbolicate_event`（独立任务与队列）→ `process_event` → `save_event`。符号化在**入库前、编排中的一步**，不是读时懒算。

符号化本身在 Rust symbolicator 里，Sentry 只是 HTTP 客户端（`lang/native/symbolicator.py:377` `process_js`）。Sentry 侧负责四件事：

- 发送帧与 `modules`（`{type: "sourcemap", code_file, debug_id}`），不带源码映射。
- 在 `/artifact-lookup` 暴露按 debug id 取 bundle 的下载地址（`api/endpoints/artifact_lookup.py`），由 symbolicator 自己拉 zip 并解码。
- 把结果合并回帧：`lang/javascript/processing.py:46` `_merge_frame`，源码上下文同样由 symbolicator 放进帧（`apply_source_context`）。
- 失败原因折成固定错误码挂到事件的 `errors`：`models/sourcemapprocessingissue.py`（`no_sourcemaps_on_release`、`debug_id_no_sourcemaps`、`no_url_match`、`sourcemap_not_found`、`invalid_sourcemap`、`malformed_sourcemap` 等）。

后传产物靠重放补救：`reprocessing2.py` 从 `preprocess_event` 重放备份的原始载荷，因此符号化必须是「输入全是数据」的可重入步骤。

bundle 的存储模型（`models/artifactbundle.py`）：

- `ArtifactBundle`：zip blob（object store）、`checksum`、`artifact_count`、`indexing_state`、`date_added`（续期基准）、`date_uploaded`。
- `DebugIdArtifactBundle`：`debug_id → bundle`，我们只保留这张索引。
- `ProjectArtifactBundle`：bundle 可同时属于多个项目。
- `ArtifactBundleIndex`（url → bundle）与 `ReleaseArtifactBundle`（release/dist）只服务老式上传，首期不做。
- 索引来源是 zip 里的 `manifest.json`：`files[path] = { url, type, headers: { "debug-id": ... } }`（`ArtifactBundleArchive._build_memory_maps`）。

保留：`artifact_bundle_retention()` = 90 天 + 续期阈值；bundle 被符号化命中时续期（`debug_files/artifact_bundles.py:234` `maybe_renew_artifact_bundles`），清理按 `date_added` 过期。

上传协议（`sentry-cli` 走这一套）：

1. `GET /api/0/organizations/{org}/chunk-upload/` 取参数：`chunkSize`、`chunksPerRequest`、`maxFileSize`、`hashAlgorithm: "sha1"`、`compression`、`accept`（`api/endpoints/chunk.py`）。`accept` 里没有 `artifact_bundles_v2` 时 CLI 走老式 release files 流程。
2. `POST` 同名端点，multipart，每个 part 名字是内容 sha1，可多个 part。
3. `POST /api/0/organizations/{org}/artifactbundle/assemble/`，body `{version?, dist?, projects, checksum, chunks}`，响应 `{state, missingChunks, detail}`，`state ∈ not_found | created | assembling | ok | error`；`missingChunks` 非空时先补传再重发；`chunks` 为空表示轮询（`api/endpoints/organization_artifactbundle_assemble.py`、`tasks/assemble.py` 的 `AssembleTask.ARTIFACT_BUNDLE`）。

## 本仓库的决策

**时机**。跟 Sentry 一致：worker 里、归一化之后、归组与入库之前符号化，结果落进事件本身。`apps/worker/src/event_manager.ts` 的 `save` 现在依次做 normalize → describe/grouping → 事务写入，符号化插在 normalize 与 describe 之间，并且放在事务外（解压与 VLQ 解码是 CPU 活）。归组读到的是还原后的路径与函数名，所以后续 Issue 身份才稳定；已存在的 Issue 不因这次改造重新分组。`raw` 已经整份保留，符号化是纯函数，后传产物的重放留到后续期做批量任务，不做读时懒算。

**包边界**。两包，不合并：

- `packages/symbolication`：纯逻辑，无存储依赖。输入帧、`modules` 与一个取 bundle 的端口，输出还原后的帧与诊断码。用 `@jridgewell/trace-mapping` 解码，源码上下文优先 `sourcesContent`，缺失时从 bundle 内的源文件取。替换成外部服务时只换实现。
- `packages/artifacts`：bundle 的 zip/manifest 解析、校验、索引、Postgres 适配、保留与续期、进程内 archive 缓存。向上提供 `packages/symbolication` 需要的端口。

**只做 debug id**。帧所属文件用 `debug_meta.images[].debug_id` 定位 bundle，bundle 内用 manifest 的 `debug-id` 索引找 `type ∈ {minified_source, source_map, source}` 的条目。`version`/`dist` 只记录在 bundle 上供展示，不参与查找。

**存储与保留**。单库 Postgres：`artifact_blobs`（checksum 去重的 zip 内容）、`artifact_bundles`（组织、checksum、计数、`expires_at`）、`artifact_bundle_files`（`debug_id`、`url`、`type`）、`artifact_bundle_projects`。保留 90 天，符号化命中时把 `expires_at` 往后推，清理由 worker 的 pruner 承担。首期单 bundle 上限与每组织总量上限写在配置里，超限走 4xx。

## 帧与事件的模型缺口

- `packages/events/src/interfaces/exception.ts` 的 `FrameSchema` 只有 `filename/abs_path/function/lineno/colno/in_app`，需要补 `context_line`、`pre_context`、`post_context` 与符号化标记。
- `debug_meta` 现在只存在于未校验的 `raw` 里，需要进 `EventSchema` 才能参与查找。
- 事件缺 `errors` 字段，诊断码没有落脚点；控制台要读它做「为什么没还原」。

## 事件侧的实际形状

`@sentry/core` 的 `utils/prepareEvent.js` 先给每个帧写 `frame.debug_id`（按 filename 查 `_sentryDebugIds`），随后 `applyDebugMeta` 把这些 id 搬到 `event.debug_meta.images` 并**删掉 `frame.debug_id`**：

```json
{
  "debug_meta": {
    "images": [
      {
        "type": "sourcemap",
        "code_file": "https://host/assets/index-CCHQyPjR.js",
        "debug_id": "91d597eb-dba9-460b-81e9-b412615d42a7"
      }
    ]
  }
}
```

要点：`code_file` 取帧的 `abs_path`（有则优先）否则 `filename`，与 `filename` 是同一字符串；id 是带连字符的小写 uuid。所以符号化时是先用 `abs_path`/`filename` 去 `images` 里找 `code_file`，再用这个 id 找 bundle——一事件多文件时每帧各自的 id。

## 已抓到的协议事实

用 `@sentry/vite-plugin` 11.27 + `sentry`（新 CLI，0.50.0，`getsentry/toolkit` 的 Node 实现，不再是 Rust `sentry-cli`）对一个最小 vite 项目跑通：

1. `GET /api/0/organizations/{org}/` 解析组织。
2. `POST /api/0/organizations/{org}/artifactbundle/assemble/`，body `{"checksum": "<zip sha1>", "chunks": ["<chunk sha1>"], "projects": ["<slug>"]}`，没给 release 时没有 `version`/`dist`。
3. 服务端 `{"state": "not_found", "missingChunks": [...]}`。
4. `POST /api/0/organizations/{org}/chunk-upload/`，multipart，part 名是 `file`，**文件名是 chunk 内容的 sha1**，内容就是 chunk 字节。
5. 再发一次 assemble → `{"state": "created"}`，CLI 就此收工并打印上传成功。**`created` 即成功，不轮询到 `ok`**；`ok` 只出现在重复提交或后台已完成的情形。
6. 小文件单 chunk 时 CLI 不会先取 `GET chunk-upload` 的参数；首轮把 `chunkSize` 压到 4096 时才先取参数再分片。分片轮询节奏仍需用大产物验证。

bundle 是个 zip，结构：

```
manifest.json
_/_/assets/index-CCHQyPjR.js
_/_/assets/index-CCHQyPjR.js.map
```

```json
{
  "org": "test-org",
  "project": "test-project",
  "files": {
    "_/_/assets/index-CCHQyPjR.js": {
      "url": "~/assets/index-CCHQyPjR.js",
      "type": "minified_source",
      "headers": {
        "debug-id": "91d597eb-dba9-460b-81e9-b412615d42a7",
        "Sourcemap": "index-CCHQyPjR.js.map"
      }
    },
    "_/_/assets/index-CCHQyPjR.js.map": {
      "url": "~/assets/index-CCHQyPjR.js.map",
      "type": "source_map",
      "headers": { "debug-id": "91d597eb-dba9-460b-81e9-b412615d42a7" }
    }
  }
}
```

索引只需要读 manifest：zip 内路径 → `url`、`type`、`headers.debug-id`（小写带连字符）。`sources` 为 `../../src/main.ts` 这类相对路径，`sourcesContent` 带全量原始源码，所以源码上下文不必依赖 bundle 里的源文件；但 `sourcesContent` 缺失时只能靠 `type: source` 的条目，首期允许退化。

## 重复注入

构建插件注入了 `0f77e225…`（只有 `_sentryDebugIds` 运行时片段），随后 CLI 又注入自己生成的 `91d597eb…`（运行时片段 + 文件末尾 `//# debugId=`）并把它写进 manifest。两份注册都在同一文件里。SDK 建 filename → id 映射时按 `Object.keys` 顺序遍历，后者覆盖前者：浏览器发 `0f77e225…`，bundle 索引的是 `91d597eb…`——符号化必然失败，且现象是「产物明明传了」。控制台必须在诊断面明确报出这种不匹配，而不是笼统地说没上传。

## 仍需验证

1. 大产物下的分片：`chunksPerRequest`、并发、`compression: ["gzip"]` 时 `Content-Encoding` 与 part 名的关系；assemble 轮询到 `ok` 的节奏。
2. 经典 Rust `sentry-cli` 与 Node 版 `sentry` 的差异，尤其是对相对 `url`（`supports_relative_url`）和 `accept` 的判定。
3. 浏览器 SDK 真实事件里 `code_file` 是绝对 URL 还是路径（取决于部署位置与 `RewriteFrames`）。
4. bundle 里 `type: source` 条目出现的条件（CLI 未产出，可能只在 `--no-rewrite` 或 monorepo 布局下出现）。

## 落地顺序

1. 协议兼容：chunk-upload 两个方法与 assemble，加存储与 debug id 索引，跑通真实 `sentry-cli` 上传。
2. `packages/symbolication`：解码、帧还原、源码上下文、诊断码。
3. worker 接入：`event_manager.save` 里的符号化步骤，诊断码写进事件。
4. 控制台：项目设置的 Source Maps 页（bundle 列表、debug id、上传指引）与 Issue 详情的诊断提示。已完成：列表与详情页复刻 Sentry 的 `Source Map Uploads` 版式，Issue 详情的栈帧显示源码上下文，`errors` 里的诊断码翻成一句话并链到上传页。

## 进展

第 1 步已完成：`packages/artifacts` 提供 chunk 与 bundle 的存储与索引，api 提供三个 `/api/0/` 端点，worker 的 pruner 清理过期 bundle。已用新版 `sentry` CLI 对本地服务跑通全流程（上传、索引、重复上传幂等）。

第 2、3 步已完成：`packages/symbolication` 用 `@jridgewell/trace-mapping` 还原帧并取源码上下文；worker 在归一化之前符号化，bundle 通过 `ArtifactStore.bundlesForDebugIds` 按项目与 debug id 读取。诊断码写进事件的 `raw.errors`（Sentry 的 `errors[]` 形状），帧本身带上 `context_line`、`pre_context`、`post_context`。

端到端验过：`index-CCHQyPjR.js:2:1139` 还原成 `src/main.ts:10:15` 并带源码上下文；没有 `debug_meta` 的事件保留原帧，并在 `errors` 记一条 `frame_without_debug_id`；debug id 对不上产物时记 `bundle_missing`。
