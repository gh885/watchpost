import { Layer } from "effect"

import type { EventTable } from "../event-table.ts"
import { IssueStore } from "../service.ts"
import { expireSnoozes } from "./ignore.ts"
import { listIssues } from "./list/query.ts"
import { listMergedIssues, mergeIssues, resolveIssueId, unmergeIssue } from "./merge.ts"
import {
  listIssueOccurrences,
  pruneIssueOccurrences,
  recordIssueOccurrence,
} from "./occurrences.ts"
import { recordIssue } from "./record.ts"
import { forgetIssueReleases, recordIssueRelease } from "./releases.ts"
import { listIssueTags, listTagKeys, listTagValues } from "./tags.ts"
import {
  deleteIssue,
  getIssue,
  setIssueAssignee,
  setIssuePriority,
  setIssueStatus,
} from "./triage.ts"
import { createSavedView, deleteSavedView, listSavedViews, updateSavedView } from "./views.ts"

export const issueStoreLayer = (events: EventTable) =>
  Layer.succeed(
    IssueStore,
    IssueStore.of({
      record: (input) => recordIssue(events, input),
      recordOccurrence: recordIssueOccurrence,
      listOccurrences: listIssueOccurrences,
      pruneOccurrences: pruneIssueOccurrences,
      recordRelease: recordIssueRelease,
      forgetReleases: forgetIssueReleases,
      list: (projectId, options) => listIssues(events, projectId, options),
      tags: (projectId, issueId, options) => listIssueTags(events, projectId, issueId, options),
      tagValues: (projectId, key, search, limit) =>
        listTagValues(events, projectId, key, search, limit),
      tagKeys: (projectId, search, limit) => listTagKeys(events, projectId, search, limit),
      listViews: listSavedViews,
      createView: createSavedView,
      updateView: updateSavedView,
      deleteView: deleteSavedView,
      get: (projectId, issueId, options) => getIssue(events, projectId, issueId, options),
      setStatus: (projectId, issueId, status, actorId, resolution, ignore) =>
        setIssueStatus(events, projectId, issueId, status, actorId, resolution, ignore),
      expireSnoozes,
      delete: (projectId, issueId, actorId) => deleteIssue(events, projectId, issueId, actorId),
      setPriority: setIssuePriority,
      setAssignee: setIssueAssignee,
      resolveId: resolveIssueId,
      merge: (projectId, issueIds, actorId) => mergeIssues(events, projectId, issueIds, actorId),
      listMerged: listMergedIssues,
      unmerge: (projectId, issueId, mergedIssueId, actorId) =>
        unmergeIssue(events, projectId, issueId, mergedIssueId, actorId),
    }),
  )
