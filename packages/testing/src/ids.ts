import { EventIdSchema, type EventId } from "@watchpost/events"
import {
  IssueIdSchema,
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
  type IssueId,
  type OrganizationId,
  type ProjectId,
  type Slug,
  type TeamId,
} from "@watchpost/wire"
import { Option, Schema } from "effect"

const decode =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (input: I): A =>
    Option.getOrThrow(Schema.decodeOption(schema)(input))

const decodeProjectId = decode(ProjectIdSchema)
const decodeEventIdRaw = decode(EventIdSchema)
const decodeIssueIdRaw = decode(IssueIdSchema)
const decodeOrganizationId = decode(OrganizationIdSchema)
const decodeTeamId = decode(TeamIdSchema)
const decodeSlug = decode(SlugSchema)

export const projectId = (raw: string): ProjectId => decodeProjectId(raw)

export const eventId = (index: number): EventId =>
  decodeEventIdRaw(index.toString(16).padStart(32, "0"))

export const decodeEventId = (raw: string): EventId => decodeEventIdRaw(raw)

export const issueId = (index: number): IssueId =>
  decodeIssueIdRaw(`019845e1-682f-4b02-a706-${index.toString(16).padStart(12, "0")}`)

export const decodeIssueId = (raw: string): IssueId => decodeIssueIdRaw(raw)

export const organizationId = (raw: string): OrganizationId => decodeOrganizationId(raw)

export const teamId = (raw: string): TeamId => decodeTeamId(raw)

export const slug = (raw: string): Slug => decodeSlug(raw)
