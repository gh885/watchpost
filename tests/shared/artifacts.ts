import { createHash } from "node:crypto"

import { AssembleStateSchema, ChecksumSchema, type SourceFileType } from "@watchpost/artifacts"
import { fetchHttp } from "@watchpost/testing/http"
import { Option, Schema } from "effect"
import { zipSync } from "fflate"

export const AssembleResponseSchema = Schema.Struct({
  state: AssembleStateSchema,
  missingChunks: Schema.Array(ChecksumSchema),
  detail: Schema.NullOr(Schema.String),
})

const decodeAssembleResponse = (text: string) =>
  Option.getOrThrow(Schema.decodeOption(Schema.fromJsonString(AssembleResponseSchema))(text))

export type ArtifactFileSpec = {
  readonly archivePath: string
  readonly url: string
  readonly type: SourceFileType
  readonly headers?: Readonly<Record<string, string>>
  readonly content: Uint8Array
}

export type ArtifactChunk = { readonly hash: string; readonly bytes: Uint8Array }

const sha1Hex = (bytes: Uint8Array): string => createHash("sha1").update(bytes).digest("hex")

export const buildArtifactArchive = (options: {
  readonly org: string
  readonly project: string
  readonly release: string
  readonly files: readonly ArtifactFileSpec[]
  readonly chunkCount?: number
}) => {
  const files = Object.fromEntries(
    options.files.map((file) => [
      file.archivePath,
      { url: file.url, type: file.type, headers: file.headers ?? {} },
    ]),
  )
  const manifest = new TextEncoder().encode(
    JSON.stringify({ org: options.org, project: options.project, release: options.release, files }),
  )
  const entries: Record<string, Uint8Array> = { "manifest.json": manifest }
  for (const file of options.files) entries[file.archivePath] = file.content
  const archive = zipSync(entries)
  const parts = options.chunkCount ?? 1
  const chunks = Array.from({ length: parts }, (_, index) => {
    const start = Math.floor((archive.byteLength * index) / parts)
    const end =
      index === parts - 1
        ? archive.byteLength
        : Math.floor((archive.byteLength * (index + 1)) / parts)
    const bytes = archive.subarray(start, end)
    return { hash: sha1Hex(bytes), bytes }
  })
  return { checksum: sha1Hex(archive), chunks, chunkHashes: chunks.map((chunk) => chunk.hash) }
}

export const buildChunkUploadForm = (chunks: readonly ArtifactChunk[]): FormData => {
  const form = new FormData()
  for (const chunk of chunks) {
    form.append("file", new Blob([Uint8Array.from(chunk.bytes)]), chunk.hash)
  }
  return form
}

export const uploadAndAssembleBundle = async (options: {
  readonly apiUrl: string
  readonly token: string
  readonly organizationSlug: string
  readonly projectSlug: string
  readonly release: string
  readonly files: readonly ArtifactFileSpec[]
}): Promise<void> => {
  const { apiUrl, token, organizationSlug: org, projectSlug: project, release, files } = options
  const bundle = buildArtifactArchive({ org, project, release, files })
  const auth = { authorization: `Bearer ${token}` }
  const prefix = `${apiUrl}/api/0/organizations/${encodeURIComponent(org)}`

  const upload = await fetchHttp(`${prefix}/chunk-upload/`, {
    method: "POST",
    headers: auth,
    body: buildChunkUploadForm(bundle.chunks),
  })
  if (upload.status !== 204) throw new Error(`分片上传失败：HTTP ${upload.status} ${upload.text}`)

  const assemble = await fetchHttp(`${prefix}/artifactbundle/assemble/`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      checksum: bundle.checksum,
      chunks: bundle.chunkHashes,
      projects: [project],
      version: release,
    }),
  })
  if (assemble.status < 200 || assemble.status >= 300) {
    throw new Error(`产物组装失败：HTTP ${assemble.status} ${assemble.text}`)
  }
  const assembled = decodeAssembleResponse(assemble.text)
  if (assembled.state !== "created" && assembled.state !== "ok") {
    throw new Error(`产物组装状态异常：${assembled.state} (${assembled.detail ?? ""})`)
  }
}
