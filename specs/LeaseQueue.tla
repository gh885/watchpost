---- MODULE LeaseQueue ----
EXTENDS Naturals, FiniteSets

CONSTANTS
  Workers,
  MaxAttempts,
  MaxIngests,
  MaxManualRetries,
  MaxCrashes,
  MaxExpiries,
  AllowManualRetry

ASSUME Workers # {}
ASSUME MaxAttempts \in Nat /\ MaxAttempts >= 1
ASSUME MaxIngests \in Nat /\ MaxIngests >= 1
ASSUME MaxManualRetries \in Nat
ASSUME MaxCrashes \in Nat
ASSUME MaxExpiries \in Nat
ASSUME AllowManualRetry \in BOOLEAN

VARIABLES
  dedupPresent,
  dedupPrunable,
  rowState,
  attempts,
  leaseToken,
  leaseExpired,
  backoffReady,
  lastError,
  nextToken,
  ingestCount,
  manualRetries,
  crashes,
  expiries,
  eventPresent,
  eventCount,
  completedCount,
  eventPruned,
  inboxPrunable,
  wStage,
  wToken,
  wAttempts,
  wRetryable,
  wErrKind

vars == <<
  dedupPresent, dedupPrunable,
  rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
  nextToken, ingestCount, manualRetries, crashes, expiries,
  eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
  wStage, wToken, wAttempts, wRetryable, wErrKind
>>

RowStates == {"absent", "pending", "processing", "failed"}
ErrKinds == {"none", "transient", "terminal"}
WorkerStages == {"idle", "checking", "executing", "txDuplicate", "settlingFail", "settlingExhaust"}

HasActiveHolder ==
  \E w \in Workers : wStage[w] # "idle" /\ wToken[w] = leaseToken

ResetWorker(w) ==
  /\ wStage' = [wStage EXCEPT ![w] = "idle"]
  /\ wToken' = [wToken EXCEPT ![w] = 0]
  /\ wAttempts' = [wAttempts EXCEPT ![w] = 0]
  /\ wRetryable' = [wRetryable EXCEPT ![w] = FALSE]
  /\ wErrKind' = [wErrKind EXCEPT ![w] = "none"]

Init ==
  /\ dedupPresent = FALSE
  /\ dedupPrunable = FALSE
  /\ rowState = "absent"
  /\ attempts = 0
  /\ leaseToken = 0
  /\ leaseExpired = FALSE
  /\ backoffReady = FALSE
  /\ lastError = "none"
  /\ nextToken = 1
  /\ ingestCount = 0
  /\ manualRetries = 0
  /\ crashes = 0
  /\ expiries = 0
  /\ eventPresent = FALSE
  /\ eventCount = 0
  /\ completedCount = 0
  /\ eventPruned = FALSE
  /\ inboxPrunable = FALSE
  /\ wStage = [w \in Workers |-> "idle"]
  /\ wToken = [w \in Workers |-> 0]
  /\ wAttempts = [w \in Workers |-> 0]
  /\ wRetryable = [w \in Workers |-> FALSE]
  /\ wErrKind = [w \in Workers |-> "none"]

Enqueue ==
  /\ ingestCount < MaxIngests
  /\ ingestCount' = ingestCount + 1
  /\ IF ~dedupPresent /\ rowState = "absent"
     THEN /\ dedupPresent' = TRUE
          /\ dedupPrunable' = FALSE
          /\ rowState' = "pending"
          /\ attempts' = 0
          /\ leaseToken' = 0
          /\ leaseExpired' = FALSE
          /\ backoffReady' = TRUE
          /\ lastError' = "none"
          /\ inboxPrunable' = FALSE
     ELSE UNCHANGED <<dedupPresent, dedupPrunable, rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError, inboxPrunable>>
  /\ UNCHANGED <<
       nextToken, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

BackoffExpire ==
  /\ rowState = "pending"
  /\ ~backoffReady
  /\ backoffReady' = TRUE
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, leaseExpired, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

LeaseExpireOrphan ==
  /\ rowState = "processing"
  /\ ~leaseExpired
  /\ ~HasActiveHolder
  /\ leaseExpired' = TRUE
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

LeaseExpireWhileActive ==
  /\ rowState = "processing"
  /\ ~leaseExpired
  /\ HasActiveHolder
  /\ expiries < MaxExpiries
  /\ leaseExpired' = TRUE
  /\ expiries' = expiries + 1
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

Claim(w) ==
  /\ wStage[w] = "idle"
  /\ \/ (rowState = "pending" /\ backoffReady)
     \/ (rowState = "processing" /\ leaseExpired)
  /\ rowState' = "processing"
  /\ attempts' = attempts + 1
  /\ leaseToken' = nextToken
  /\ leaseExpired' = FALSE
  /\ backoffReady' = FALSE
  /\ inboxPrunable' = FALSE
  /\ nextToken' = nextToken + 1
  /\ wStage' = [wStage EXCEPT ![w] = "checking"]
  /\ wToken' = [wToken EXCEPT ![w] = nextToken]
  /\ wAttempts' = [wAttempts EXCEPT ![w] = attempts + 1]
  /\ wRetryable' = [wRetryable EXCEPT ![w] = FALSE]
  /\ wErrKind' = [wErrKind EXCEPT ![w] = "none"]
  /\ UNCHANGED <<dedupPresent, dedupPrunable, lastError, ingestCount, manualRetries, crashes, expiries, eventPresent, eventCount, completedCount, eventPruned>>

BudgetCheck(w) ==
  /\ wStage[w] = "checking"
  /\ wStage' = [wStage EXCEPT ![w] = IF wAttempts[w] > MaxAttempts THEN "settlingExhaust" ELSE "executing"]
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wToken, wAttempts, wRetryable, wErrKind
     >>

ExecuteSuccess(w) ==
  /\ wStage[w] = "executing"
  /\ IF ~eventPresent
     THEN /\ IF rowState = "processing" /\ leaseToken = wToken[w] /\ ~leaseExpired
             THEN /\ eventPresent' = TRUE
                  /\ eventCount' = eventCount + 1
                  /\ completedCount' = completedCount + 1
                  /\ rowState' = "absent"
                  /\ attempts' = 0
                  /\ leaseToken' = 0
                  /\ leaseExpired' = FALSE
                  /\ backoffReady' = FALSE
                  /\ lastError' = "none"
                  /\ inboxPrunable' = FALSE
             ELSE UNCHANGED <<
                    eventPresent, eventCount, completedCount,
                    rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError, inboxPrunable
                  >>
          /\ ResetWorker(w)
     ELSE /\ wStage' = [wStage EXCEPT ![w] = "txDuplicate"]
          /\ UNCHANGED <<
               rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError, inboxPrunable,
               eventPresent, eventCount, completedCount, wToken, wAttempts, wRetryable, wErrKind
             >>
  /\ UNCHANGED <<dedupPresent, dedupPrunable, nextToken, ingestCount, manualRetries, crashes, expiries, eventPruned>>

CompleteDuplicate(w) ==
  /\ wStage[w] = "txDuplicate"
  /\ IF rowState = "processing" /\ leaseToken = wToken[w] /\ ~leaseExpired
     THEN /\ rowState' = "absent"
          /\ attempts' = 0
          /\ completedCount' = completedCount + 1
          /\ leaseToken' = 0
          /\ leaseExpired' = FALSE
          /\ backoffReady' = FALSE
          /\ lastError' = "none"
          /\ inboxPrunable' = FALSE
     ELSE UNCHANGED <<rowState, attempts, completedCount, leaseToken, leaseExpired, backoffReady, lastError, inboxPrunable>>
  /\ ResetWorker(w)
  /\ UNCHANGED <<dedupPresent, dedupPrunable, nextToken, ingestCount, manualRetries, crashes, expiries, eventPresent, eventCount, eventPruned>>

ExecuteFail(w, retryable) ==
  /\ wStage[w] = "executing"
  /\ wStage' = [wStage EXCEPT ![w] = "settlingFail"]
  /\ wRetryable' = [wRetryable EXCEPT ![w] = retryable]
  /\ wErrKind' = [wErrKind EXCEPT ![w] = IF retryable THEN "transient" ELSE "terminal"]
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wToken, wAttempts
     >>

SettleFail(w) ==
  /\ wStage[w] = "settlingFail"
  /\ IF rowState = "processing" /\ leaseToken = wToken[w]
     THEN /\ leaseToken' = 0
          /\ leaseExpired' = FALSE
          /\ lastError' = wErrKind[w]
          /\ IF wRetryable[w] /\ wAttempts[w] < MaxAttempts
             THEN /\ rowState' = "pending"
                  /\ backoffReady' = FALSE
                  /\ inboxPrunable' = FALSE
             ELSE /\ rowState' = "failed"
                  /\ backoffReady' = FALSE
                  /\ inboxPrunable' = FALSE
     ELSE UNCHANGED <<rowState, leaseToken, leaseExpired, backoffReady, lastError, inboxPrunable>>
  /\ ResetWorker(w)
  /\ UNCHANGED <<dedupPresent, dedupPrunable, attempts, nextToken, ingestCount, manualRetries, crashes, expiries, eventPresent, eventCount, completedCount, eventPruned>>

SettleExhaust(w) ==
  /\ wStage[w] = "settlingExhaust"
  /\ IF rowState = "processing" /\ leaseToken = wToken[w]
     THEN /\ rowState' = "failed"
          /\ leaseToken' = 0
          /\ leaseExpired' = FALSE
          /\ backoffReady' = FALSE
          /\ inboxPrunable' = FALSE
     ELSE UNCHANGED <<rowState, leaseToken, leaseExpired, backoffReady, inboxPrunable>>
  /\ ResetWorker(w)
  /\ UNCHANGED <<dedupPresent, dedupPrunable, attempts, lastError, nextToken, ingestCount, manualRetries, crashes, expiries, eventPresent, eventCount, completedCount, eventPruned>>

WorkerCrash(w) ==
  /\ wStage[w] # "idle"
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ ResetWorker(w)
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable
     >>

ManualRetry ==
  /\ AllowManualRetry
  /\ rowState = "failed"
  /\ manualRetries < MaxManualRetries
  /\ manualRetries' = manualRetries + 1
  /\ rowState' = "pending"
  /\ attempts' = 0
  /\ leaseToken' = 0
  /\ leaseExpired' = FALSE
  /\ backoffReady' = TRUE
  /\ lastError' = "none"
  /\ inboxPrunable' = FALSE
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       nextToken, ingestCount, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

InboxAgeOut ==
  /\ rowState = "failed"
  /\ ~inboxPrunable
  /\ inboxPrunable' = TRUE
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

PruneInbox ==
  /\ rowState = "failed"
  /\ inboxPrunable
  /\ rowState' = "absent"
  /\ attempts' = 0
  /\ leaseToken' = 0
  /\ leaseExpired' = FALSE
  /\ backoffReady' = FALSE
  /\ lastError' = "none"
  /\ inboxPrunable' = FALSE
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

DedupAgeOut ==
  /\ dedupPresent
  /\ ~dedupPrunable
  /\ rowState \in {"absent", "failed"}
  /\ dedupPrunable' = TRUE
  /\ UNCHANGED <<
       dedupPresent,
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

PruneDedup ==
  /\ dedupPresent
  /\ dedupPrunable
  /\ dedupPresent' = FALSE
  /\ dedupPrunable' = FALSE
  /\ UNCHANGED <<
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventPresent, eventCount, completedCount, eventPruned, inboxPrunable,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

PruneEvent ==
  /\ eventPresent
  /\ ~dedupPresent
  /\ rowState = "absent"
  /\ eventPresent' = FALSE
  /\ eventPruned' = TRUE
  /\ UNCHANGED <<
       dedupPresent, dedupPrunable,
       rowState, attempts, leaseToken, leaseExpired, backoffReady, lastError,
       nextToken, ingestCount, manualRetries, crashes, expiries,
       eventCount, completedCount, inboxPrunable,
       wStage, wToken, wAttempts, wRetryable, wErrKind
     >>

Quiescent ==
  /\ rowState \in {"absent", "failed"}
  /\ \A w \in Workers : wStage[w] = "idle"
  /\ UNCHANGED vars

Next ==
  \/ Enqueue
  \/ BackoffExpire
  \/ LeaseExpireOrphan
  \/ LeaseExpireWhileActive
  \/ ManualRetry
  \/ InboxAgeOut
  \/ PruneInbox
  \/ DedupAgeOut
  \/ PruneDedup
  \/ PruneEvent
  \/ Quiescent
  \/ \E w \in Workers :
       \/ Claim(w)
       \/ BudgetCheck(w)
       \/ ExecuteSuccess(w)
       \/ CompleteDuplicate(w)
       \/ ExecuteFail(w, TRUE)
       \/ ExecuteFail(w, FALSE)
       \/ SettleFail(w)
       \/ SettleExhaust(w)
       \/ WorkerCrash(w)

Fairness ==
  /\ WF_vars(BackoffExpire)
  /\ WF_vars(LeaseExpireOrphan)
  /\ \A w \in Workers :
       /\ WF_vars(Claim(w))
       /\ WF_vars(BudgetCheck(w))
       /\ WF_vars(ExecuteSuccess(w))
       /\ WF_vars(CompleteDuplicate(w))
       /\ WF_vars(SettleFail(w))
       /\ WF_vars(SettleExhaust(w))

Spec == Init /\ [][Next]_vars /\ Fairness

TypeOK ==
  /\ dedupPresent \in BOOLEAN
  /\ dedupPrunable \in BOOLEAN
  /\ rowState \in RowStates
  /\ attempts \in Nat
  /\ leaseToken \in Nat
  /\ leaseExpired \in BOOLEAN
  /\ backoffReady \in BOOLEAN
  /\ lastError \in ErrKinds
  /\ nextToken \in Nat /\ nextToken >= 1
  /\ ingestCount \in 0..MaxIngests
  /\ manualRetries \in 0..MaxManualRetries
  /\ crashes \in 0..MaxCrashes
  /\ expiries \in 0..MaxExpiries
  /\ eventPresent \in BOOLEAN
  /\ eventCount \in Nat
  /\ completedCount \in Nat
  /\ eventPruned \in BOOLEAN
  /\ inboxPrunable \in BOOLEAN
  /\ wStage \in [Workers -> WorkerStages]
  /\ wToken \in [Workers -> Nat]
  /\ wAttempts \in [Workers -> Nat]
  /\ wRetryable \in [Workers -> BOOLEAN]
  /\ wErrKind \in [Workers -> ErrKinds]

LeaseFieldsConsistent ==
  /\ (rowState = "processing") => (leaseToken > 0)
  /\ (rowState # "processing") => (leaseToken = 0 /\ ~leaseExpired)

AbsentHasCleanFields ==
  rowState = "absent" => (attempts = 0 /\ leaseToken = 0 /\ ~leaseExpired /\ lastError = "none")

UniqueActiveLeaseHolder ==
  rowState = "processing" =>
    Cardinality({w \in Workers : wStage[w] # "idle" /\ wToken[w] = leaseToken}) <= 1

NoExecutionOverBudget ==
  \A w \in Workers : wStage[w] = "executing" => wAttempts[w] <= MaxAttempts

AtMostOnceEventCountWithinRetention ==
  ~eventPruned => eventCount <= 1

PersistedEventMatchesCompletion ==
  eventCount <= completedCount

NoPersistedEventFailedOnSingleIngest ==
  (ingestCount = 1 /\ eventPresent) => rowState = "absent"

NoStaleLeaseOverwrite ==
  [][
    \A w \in Workers :
      (wStage[w] # "idle" /\ wStage'[w] = "idle" /\ wToken[w] # leaseToken) =>
        (rowState' = rowState /\ leaseToken' = leaseToken /\ lastError' = lastError)
  ]_vars

EventuallySettles ==
  [] (rowState \in {"pending", "processing"} => <> (rowState \in {"failed", "absent"}))

====
