---- MODULE ActionLogCursor ----
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  Consumers,
  NumTx,
  CommitWindow,
  MaxTxDuration,
  BatchSize,
  RuleCreatedAt,
  MaxTime,
  MaxCrashes

ASSUME Consumers = {"worker", "alerts"}
ASSUME NumTx \in Nat /\ NumTx >= 2
ASSUME CommitWindow \in Nat /\ CommitWindow >= 1
ASSUME MaxTxDuration \in Nat /\ MaxTxDuration < CommitWindow
ASSUME BatchSize \in Nat /\ BatchSize >= 1
ASSUME RuleCreatedAt \in Nat
ASSUME MaxTime \in Nat /\ MaxTime > CommitWindow
ASSUME MaxCrashes \in Nat

TxIds == 1..NumTx

VARIABLES
  now,
  nextId,
  txState,
  txOccurredAt,
  txPruned,
  cursor,
  batch,
  batchIdx,
  processed,
  alertHits,
  outboxCount,
  crashes

vars == <<
  now, nextId, txState, txOccurredAt, txPruned,
  cursor, batch, batchIdx, processed, alertHits, outboxCount, crashes
>>

TxStates == {"init", "open", "committed", "aborted"}

IsOccurrence(t) == t > 1

RECURSIVE TakeOrdered(_, _)
TakeOrdered(S, limit) ==
  IF S = {} \/ limit = 0
  THEN <<>>
  ELSE LET minId == CHOOSE t \in S : \A u \in S : t <= u
       IN <<minId>> \o TakeOrdered(S \ {minId}, limit - 1)

Eligible(c) ==
  { t \in TxIds :
      /\ txState[t] = "committed"
      /\ ~txPruned[t]
      /\ txOccurredAt[t] + CommitWindow < now
      /\ t > cursor[c]
  }

Init ==
  /\ now = 0
  /\ nextId = 1
  /\ txState = [t \in TxIds |-> "init"]
  /\ txOccurredAt = [t \in TxIds |-> 0]
  /\ txPruned = [t \in TxIds |-> FALSE]
  /\ cursor = [c \in Consumers |-> 0]
  /\ batch = [c \in Consumers |-> <<>>]
  /\ batchIdx = [c \in Consumers |-> 1]
  /\ processed = [c \in Consumers |-> {}]
  /\ alertHits = {}
  /\ outboxCount = [t \in TxIds |-> 0]
  /\ crashes = 0

BeginTx ==
  /\ nextId <= NumTx
  /\ now + CommitWindow < MaxTime
  /\ txState' = [txState EXCEPT ![nextId] = "open"]
  /\ txOccurredAt' = [txOccurredAt EXCEPT ![nextId] = now]
  /\ nextId' = nextId + 1
  /\ UNCHANGED <<now, txPruned, cursor, batch, batchIdx, processed, alertHits, outboxCount, crashes>>

CommitTx(t) ==
  /\ txState[t] = "open"
  /\ now - txOccurredAt[t] <= MaxTxDuration
  /\ txState' = [txState EXCEPT ![t] = "committed"]
  /\ UNCHANGED <<now, nextId, txOccurredAt, txPruned, cursor, batch, batchIdx, processed, alertHits, outboxCount, crashes>>

AbortTx(t) ==
  /\ txState[t] = "open"
  /\ txState' = [txState EXCEPT ![t] = "aborted"]
  /\ UNCHANGED <<now, nextId, txOccurredAt, txPruned, cursor, batch, batchIdx, processed, alertHits, outboxCount, crashes>>

ReadBatch(c) ==
  /\ batch[c] = <<>>
  /\ Eligible(c) # {}
  /\ batch' = [batch EXCEPT ![c] = TakeOrdered(Eligible(c), BatchSize)]
  /\ batchIdx' = [batchIdx EXCEPT ![c] = 1]
  /\ UNCHANGED <<now, nextId, txState, txOccurredAt, txPruned, cursor, processed, alertHits, outboxCount, crashes>>

ProcessNext(c) ==
  /\ batch[c] # <<>>
  /\ batchIdx[c] <= Len(batch[c])
  /\ LET t == batch[c][batchIdx[c]]
     IN /\ processed' = [processed EXCEPT ![c] = @ \cup {t}]
        /\ batchIdx' = [batchIdx EXCEPT ![c] = @ + 1]
        /\ IF c = "alerts" /\ txOccurredAt[t] >= RuleCreatedAt /\ t \notin alertHits
           THEN /\ alertHits' = alertHits \cup {t}
                /\ outboxCount' = [outboxCount EXCEPT ![t] = @ + 1]
           ELSE UNCHANGED <<alertHits, outboxCount>>
  /\ UNCHANGED <<now, nextId, txState, txOccurredAt, txPruned, cursor, batch, crashes>>

AdvanceCursor(c) ==
  /\ batch[c] # <<>>
  /\ batchIdx[c] > Len(batch[c])
  /\ LET lastId == batch[c][Len(batch[c])]
     IN cursor' = [cursor EXCEPT ![c] = lastId]
  /\ batch' = [batch EXCEPT ![c] = <<>>]
  /\ batchIdx' = [batchIdx EXCEPT ![c] = 1]
  /\ UNCHANGED <<now, nextId, txState, txOccurredAt, txPruned, processed, alertHits, outboxCount, crashes>>

ConsumerCrash(c) ==
  /\ batch[c] # <<>>
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ batch' = [batch EXCEPT ![c] = <<>>]
  /\ batchIdx' = [batchIdx EXCEPT ![c] = 1]
  /\ UNCHANGED <<now, nextId, txState, txOccurredAt, txPruned, cursor, processed, alertHits, outboxCount>>

PruneOccurrence(t) ==
  /\ IsOccurrence(t)
  /\ txState[t] = "committed"
  /\ ~txPruned[t]
  /\ \A c \in Consumers : t <= cursor[c]
  /\ txPruned' = [txPruned EXCEPT ![t] = TRUE]
  /\ UNCHANGED <<now, nextId, txState, txOccurredAt, cursor, batch, batchIdx, processed, alertHits, outboxCount, crashes>>

Tick ==
  /\ now < MaxTime
  /\ \A t \in TxIds : txState[t] = "open" => (now + 1) - txOccurredAt[t] <= MaxTxDuration
  /\ now' = now + 1
  /\ UNCHANGED <<nextId, txState, txOccurredAt, txPruned, cursor, batch, batchIdx, processed, alertHits, outboxCount, crashes>>

Quiescent ==
  /\ now = MaxTime
  /\ \A t \in TxIds : txState[t] # "open"
  /\ \A c \in Consumers : batch[c] = <<>> /\ Eligible(c) = {}
  /\ UNCHANGED vars

Next ==
  \/ BeginTx
  \/ Tick
  \/ Quiescent
  \/ \E t \in TxIds :
       \/ CommitTx(t)
       \/ AbortTx(t)
       \/ PruneOccurrence(t)
  \/ \E c \in Consumers :
       \/ ReadBatch(c)
       \/ ProcessNext(c)
       \/ AdvanceCursor(c)
       \/ ConsumerCrash(c)

Fairness ==
  /\ WF_vars(Tick)
  /\ \A t \in TxIds : WF_vars(CommitTx(t) \/ AbortTx(t))
  /\ \A c \in Consumers :
       /\ WF_vars(ReadBatch(c))
       /\ WF_vars(ProcessNext(c))
       /\ WF_vars(AdvanceCursor(c))

Spec == Init /\ [][Next]_vars /\ Fairness

TypeOK ==
  /\ now \in 0..MaxTime
  /\ nextId \in 1..(NumTx + 1)
  /\ txState \in [TxIds -> TxStates]
  /\ txOccurredAt \in [TxIds -> 0..MaxTime]
  /\ txPruned \in [TxIds -> BOOLEAN]
  /\ cursor \in [Consumers -> 0..NumTx]
  /\ \A c \in Consumers : batchIdx[c] \in 1..(BatchSize + 1)
  /\ \A c \in Consumers : processed[c] \subseteq TxIds
  /\ alertHits \subseteq TxIds
  /\ outboxCount \in [TxIds -> 0..1]
  /\ crashes \in 0..MaxCrashes

NoSkippedCommittedAction ==
  \A c \in Consumers, t \in TxIds :
    (txState[t] = "committed" /\ t <= cursor[c]) => (t \in processed[c])

NoAbortedOrOpenConsumed ==
  \A c \in Consumers, t \in TxIds :
    (t \in processed[c]) => (txState[t] = "committed")

NoHistoricalAlertFired ==
  \A t \in alertHits : txOccurredAt[t] >= RuleCreatedAt

NoDuplicateAlertDelivery ==
  \A t \in TxIds : outboxCount[t] <= 1

AlertHitMatchesOutbox ==
  \A t \in TxIds : (t \in alertHits) <=> (outboxCount[t] = 1)

NoActionFactPruned ==
  \A t \in TxIds : (~IsOccurrence(t)) => ~txPruned[t]

CursorMonotonic ==
  [][\A c \in Consumers : cursor'[c] >= cursor[c]]_vars

EventuallyConsumed ==
  \A c \in Consumers, t \in TxIds :
    [] (txState[t] = "committed" => <> (t \in processed[c] /\ t <= cursor[c]))

EventuallyAlerted ==
  \A t \in TxIds :
    [] ((txState[t] = "committed" /\ txOccurredAt[t] >= RuleCreatedAt) => <> (t \in alertHits))

====
