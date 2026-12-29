/**
 * Mongo collection helpers + indexes for every mailer-owned collection.
 *
 * The single source of truth for `mailer_*` schemas lives in
 * `plans/02-data-model.md`. The TS interfaces here track that doc.
 *
 *   const collections = getCollections(db)
 *   await ensureIndexes(db)
 *   await collections.events.insertOne({ ... })
 */

import type { Db, Collection, ObjectId } from 'mongodb'

import type {
  SubscriptionStatus,
  SendStatus,
  TemplateKind,
  TemplateBodyFormat,
  SuppressionScope,
  SuppressionReason,
  FlowRunStatus,
  BroadcastStatus,
  HealthStatus,
  FlowGoal,
  SendExitReason,
  ProgramRunStatus,
  ProgramActionStatus,
  ProgramArm,
  ProgramDecisionReason,
} from '../../shared/enums.js'
import type { FlowStep, SegmentDefinition, ProgramDefinition, Facts } from '../../shared/types.js'
import type {
  DmarcAlert,
  DmarcAlertDelivery,
  DmarcAlertKind,
  DmarcAlertSeverity,
  DmarcDnsCheckResult,
  DmarcSettingsPatch,
} from '../../shared/dmarc-types.js'

// ---------------------------------------------------------------------------
// Document interfaces (per collection)
// ---------------------------------------------------------------------------

export interface SubscriptionDoc {
  _id?: ObjectId
  externalId: string
  status: SubscriptionStatus
  subscribedAt: Date | null
  unsubscribedAt: Date | null
  unsubscribeReason: string | null
  doiTokenHash: string | null
  doiRequestedAt: Date | null
  doiConfirmedAt: Date | null
  doiIp: string | null
  doiUserAgent: string | null
  source: string
  emailAtSubscribe: string
  createdAt: Date
  updatedAt: Date
}

export interface LeadDoc {
  _id?: ObjectId
  email: string
  source: string
  capturedFields: Record<string, unknown>
  status: 'lead' | 'promoted' | 'rejected'
  promotedToExternalId: string | null
  promotedAt: Date | null
  consentedAt: Date | null
  consentIp: string | null
  unsubscribedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface EventDoc {
  _id?: ObjectId
  externalId: string
  name: string
  properties: Record<string, unknown>
  dedupeKey: string
  occurredAt: Date
  createdAt: Date
}

export interface FlowTrigger {
  type: 'event' | 'segment_enter' | 'cron'
  eventName?: string
  segmentDefinition?: SegmentDefinition
  cronExpression?: string
  once: boolean
}

export interface FlowDraft {
  steps: FlowStep[]
  notes: string
  lastModifiedBy: string
  lastModifiedAt: Date
}

export interface FlowDoc {
  _id?: ObjectId
  slug: string
  name: string
  description: string
  trigger: FlowTrigger
  enabled: boolean
  steps: FlowStep[]
  version: number
  draft: FlowDraft | null
  goal: FlowGoal
  audience: string
  expectedVolumePerWeek: number | null
  stats: {
    activeRuns: number
    completedRuns: number
    sendsTotal: number
    sendsLast7Days: number
  }
  lastTriggerScanAt: Date | null
  publishedAt: Date | null
  publishedBy: string | null
  createdAt: Date
  updatedAt: Date
}

export interface FlowVersionDoc {
  _id?: ObjectId
  flowId: ObjectId
  version: number
  steps: FlowStep[]
  trigger: FlowTrigger
  publishedAt: Date
  publishedBy: string
}

export interface FlowRunHistoryEntry {
  stepIndex: number
  action:
    | 'entered'
    | 'wait_started'
    | 'wait_completed'
    | 'condition_evaluated'
    | 'branch_taken'
    | 'sent'
    | 'send_skipped'
    | 'send_deferred'
    | 'wait_until_parked'
    | 'wait_until_reached'
    | 'wait_until_skipped'
    | 'tagged'
    | 'event_fired'
    | 'webhook_called'
    | 'exited'
    | 'failed'
  at: Date
  details?: Record<string, unknown>
}

export interface FlowRunDoc {
  _id?: ObjectId
  externalId: string
  flowId: ObjectId
  flowSlug: string
  flowVersion: number
  emailAtEntry: string
  /**
   * Snapshot of the event that triggered this run. Properties surface in
   * templates as `{{event.*}}` and in `varsAdapter.resolve` via
   * `info.eventProperties` — this is how account/topic-scoped flows know
   * which account or topic the run is about. Null for non-event entries.
   */
  triggerEvent?: { name: string; properties: Record<string, unknown>; occurredAt: Date } | null
  /**
   * Dedupe key of the triggering event. Unique per flow (partial index) so the
   * trigger scan's overlap window can re-read an event without creating a
   * second run. Null for non-event entries (manual/API).
   */
  triggerDedupeKey?: string | null
  enteredAt: Date
  status: FlowRunStatus
  currentStepIndex: number
  currentBranchPath: Array<number | 'true' | 'false'>
  nextActionAt: Date
  attemptsForCurrentStep: number
  history: FlowRunHistoryEntry[]
  exitedAt: Date | null
  exitReason: string | null
  createdAt: Date
  updatedAt: Date
}

export interface TemplateDraft {
  subject: string
  preheader: string
  /** MJML source (when template is authored as MJML). Empty string if Maily-authored. */
  mjml: string
  /** Raw HTML source (when the template is authored as hand-written HTML). Absent otherwise. */
  html?: string
  /** Maily editor JSON (when template is authored via the WYSIWYG editor). null otherwise. */
  editorJson: Record<string, unknown> | null
  notes: string
  lastModifiedBy: string
  lastModifiedAt: Date
}

export interface TemplateDoc {
  _id?: ObjectId
  slug: string
  name: string
  description: string
  kind: TemplateKind
  fromName: string
  fromEmail: string
  replyTo: string | null
  providerOverride: string | null
  subject: string
  preheader: string
  body: {
    /** MJML source (set when published from MJML). */
    mjml: string
    /** Maily editor JSON (set when published from the WYSIWYG editor). null otherwise. */
    editorJson: Record<string, unknown> | null
    html: string
    plainText: string
    compiledAt: Date | null
  }
  variablesSchema: Record<
    string,
    {
      type: 'string' | 'number' | 'boolean' | 'date' | 'url'
      required: boolean
      description?: string
      defaultValue?: unknown
    }
  >
  draft: TemplateDraft | null
  tags: string[]
  /** Wire format for the body. Absent on documents written before 0.11. */
  bodyFormat?: TemplateBodyFormat
  /**
   * Marketing category (0.21) — a declared `MailerConfig.categories` id.
   * Changes what the unsubscribe link and one-click POST opt out of: this
   * category instead of all marketing. Rejected on transactional templates.
   * Absent/null: uncategorised marketing, exactly as before 0.21.
   */
  category?: string | null
  trackOpens: boolean
  trackClicks: boolean
  stats: {
    sent: number
    delivered: number
    opened: number
    clicked: number
    bounced: number
    complained: number
    unsubscribed: number
    lastSentAt: Date | null
  }
  publishedAt: Date | null
  publishedBy: string | null
  createdAt: Date
  updatedAt: Date
}

export interface TemplateVersionDoc {
  _id?: ObjectId
  templateId: ObjectId
  version: number
  mjml: string
  html: string
  plainText: string
  subject: string
  preheader: string
  publishedAt: Date
  publishedBy: string
}

export interface SendDoc {
  _id?: ObjectId
  dedupeKey: string
  externalId: string
  emailAtSend: string
  templateId: ObjectId
  templateSlug: string
  flowRunId: ObjectId | null
  broadcastId: ObjectId | null
  manualSendBy: string | null
  kind: TemplateKind
  provider: string
  providerMessageId: string | null
  fromName: string
  fromEmail: string
  subject: string
  bodyHash: string
  status: SendStatus
  errorMessage: string | null
  bounceType: 'hard' | 'soft' | null
  bounceReason: string | null
  /** Pre-send map: every rewritten link's linkId → original URL. Lookup target on click. */
  links: Array<{ linkId: string; url: string }>
  /** Render-time vars from the flow step or one-off send. Re-applied at dispatch. */
  vars: Record<string, unknown>
  openedAt: Date | null
  openCount: number
  /**
   * Per-open history, capped at the most recent `MAX_TRACKED_OPENS`. Exists so
   * the bot filter (`hasOpenedExcludingBots`) has something to filter on —
   * `openCount` alone cannot distinguish a scanner from a reader.
   *
   * `userAgent` is null when the requesting client sent no `User-Agent`, which
   * is common for image fetches; see `predicate.ts` for how unknown is scored.
   * Absent entirely on sends recorded before the field existed.
   */
  opens?: Array<{ openedAt: Date; userAgent: string | null }>
  firstClickAt: Date | null
  clickCount: number
  /** History of actual clicks (a linkId may appear multiple times). */
  clickedLinks: Array<{ url: string; linkId: string; clickedAt: Date; userAgent?: string | null }>
  unsubscribedAt: Date | null
  complainedAt: Date | null
  queuedAt: Date
  /** Last time the row was mutated; used by the stranded-send sweep. */
  updatedAt: Date
  sentAt: Date | null
  deliveredAt: Date | null
  /**
   * Broadcast sends: the moment the send was meant to go (scheduledAt, or
   * the recipient-local slot). A held send is re-queued with the delay that
   * remains until then.
   */
  notBefore?: Date | null
  /**
   * Template category at enqueue (0.21). Informational — dispatch re-reads the
   * template, so a category change between enqueue and dispatch applies.
   */
  category?: string | null
  /** Why a never-sent row stopped (0.21). Set with `status: 'cancelled'`. */
  exitReason?: SendExitReason | null
  /**
   * Contact-policy state (0.21), set when the policy deferred this send.
   * `firstDeferredAt` never moves; `count` increments per deferral.
   */
  policyDeferral?: {
    reason: ContactPolicyReason
    firstDeferredAt: Date
    count: number
    /**
     * When the most recent blackout deferral ended. Deferral expiry
     * (`deferral.maxHours`) is measured from max(queuedAt, this), so a
     * blackout can never use up the budget and cause a drop after release.
     */
    blackoutEndedAt?: Date
    /**
     * When the recipient's own activity first held this send. Never moves:
     * `quietAfterActivity.maxHoldHours` is measured from it.
     */
    activityHeldSince?: Date
  } | null
  /** IANA zone the contact policy falls back to when the contact has none (Programs: the `timezone` fact). */
  timezoneHint?: string | null
  /** Present on Program sends (0.21). See plans/15-programs.md §5.3. */
  program?: SendProgramInfo | null
}

/**
 * Short-lived per-recipient mutex for the contact policy stage (0.21).
 * `_id` is the lower-cased address, so at most one holder exists; `expiresAt`
 * bounds a crashed holder and a TTL index clears abandoned rows.
 */
export interface ContactLockDoc {
  _id: string
  owner: string
  expiresAt: Date
}

export type ContactPolicyReason = 'min_gap' | 'rolling_cap' | 'quiet_hours' | 'recent_activity' | 'priority' | 'blackout'

export interface SendProgramInfo {
  slug: string
  subjectId: string
  runId: ObjectId
  /** `$sunset-ask` for the sunset ask email. */
  actionId: string
  actionVersion: number
  /** 1-based position on the ladder. */
  attempt: number
  /** Ladder number for this action; increments when a cooldown re-opens it. */
  ladder: number
  /** Reserved; always 'default' in 0.21. */
  variantId: 'default'
  decisionId: ObjectId
  /** Template `publishedAt` at decision time, as epoch ms. Null when never published. */
  templateVersion: number | null
  holdout: boolean
  /** Set once the run's attempt counter has been advanced for this send's decision. */
  counted?: boolean
}

export interface SuppressionDoc {
  _id?: ObjectId
  email: string | null
  emailHash: string
  scope: SuppressionScope
  reason: SuppressionReason
  source: string
  notes: string | null
  addedAt: Date
  expiresAt: Date | null
}

export interface BroadcastDoc {
  _id?: ObjectId
  slug: string
  name: string
  templateSlug: string
  segmentDefinition: SegmentDefinition
  status: BroadcastStatus
  scheduledAt: Date | null
  startedAt: Date | null
  completedAt: Date | null
  confirmationRequired: boolean
  confirmedCount: number | null
  confirmedAt: Date | null
  confirmedBy: string | null
  recipientCount: number | null
  /** When true, dispatch fires each recipient at their local-timezone equivalent of `scheduledAt`. */
  respectRecipientTimezone?: boolean
  /**
   * Native waves: the most send rows this broadcast may have. Dispatch stops
   * enqueueing when the broadcast's send rows (every status, earlier waves
   * included) reach it, and parks the broadcast in `paused` with
   * `pauseReason.code === 'cap_reached'` if eligible recipients remain.
   * Raising it and resuming sends the next slice. Null or absent: no cap.
   */
  recipientCap?: number | null
  /** Order recipients are taken in (host-side sort). Null or absent: the adapter's own order. */
  order?: BroadcastOrder | null
  /** Set while `status === 'paused'`. */
  pausedAt?: Date | null
  pauseReason?: BroadcastPauseReason | null
  /** Lease held by the one dispatcher allowed to enqueue for this broadcast. */
  dispatchLeaseId?: string | null
  /** Bumped on every (re)start of dispatch; part of the dispatch job id. */
  dispatchGeneration?: number
  /** Why dispatch set status 'failed'. */
  failureReason?: string | null
  /** Per-broadcast overrides of `MailerConfig.broadcastStopRules`. */
  stopRules?: Partial<{
    enabled: boolean
    hardBounceRatePct: number
    complaintRatePct: number
    unsubscribeRatePct: number
    minSample: number
  }> | null
  /**
   * First stop-rule breach seen after the broadcast had nothing left to
   * hold (status 'sent', no queued sends) — recorded, since there was
   * nothing to pause.
   */
  stopRuleBreach?: { at: Date; sample: number; breaches: StopRuleBreach[] } | null
  stats: {
    sent: number
    delivered: number
    opened: number
    clicked: number
    bounced: number
    complained: number
    unsubscribed: number
  }
  createdAt: Date
  createdBy: string
  updatedAt: Date
}

export interface BroadcastOrder {
  /** A host field, e.g. `updatedAt` for "most recently active first" with `direction: 'desc'`. */
  field: string
  direction: 'asc' | 'desc'
}

export interface StopRuleBreach {
  rule: 'hardBounceRatePct' | 'complaintRatePct' | 'unsubscribeRatePct'
  count: number
  ratePct: number
  thresholdPct: number
}

export interface BroadcastPauseReason {
  /**
   * cap_reached     — the wave's recipientCap is spent; raise it and resume.
   * stop_rule       — a per-broadcast bounce/complaint/unsubscribe threshold was crossed.
   * circuit_breaker — the sender domain's marketing circuit breaker tripped.
   * manual          — paused by an operator.
   */
  code: 'cap_reached' | 'stop_rule' | 'circuit_breaker' | 'manual'
  message: string
  at: Date
  details?: Record<string, unknown>
}

export interface OutboxDoc {
  _id?: ObjectId
  payload: {
    type: 'event' | 'upsert_subscription' | 'unsubscribe'
    data: Record<string, unknown>
    dedupeKey: string
  }
  status: 'pending' | 'processed' | 'failed' | 'duplicate'
  attempts: number
  lastAttemptAt: Date | null
  lastError: string | null
  enqueuedAt: Date
  processedAt: Date | null
}

export interface AuditLogDoc {
  _id?: ObjectId
  actor: string
  action: string
  resource: { collection: string; id?: ObjectId | string; slug?: string }
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  diffSummary: string | null
  ip: string | null
  userAgent: string | null
  requestId: string | null
  occurredAt: Date
}

export interface WebhookEventDoc {
  _id?: ObjectId
  provider: string
  providerEventId: string
  eventType: string
  normalizedType: 'delivered' | 'open' | 'click' | 'bounce' | 'complaint' | 'unsubscribe' | 'spam_report'
  providerMessageId: string
  email: string
  occurredAt: Date
  receivedAt: Date
  processed: boolean
  raw: unknown
}

/**
 * Health bucket. One doc per (senderDomain, kind) pair plus a single aggregate
 * doc with _id='agg' that rolls up everything.
 *
 *   _id: 'agg'                              // cross-domain, cross-kind roll-up
 *   _id: 'd:<senderDomain>|k:<kind>'        // per-bucket
 *
 * The aggregate is informational only — it never trips. Trips live on
 * buckets so one subdomain tanking doesn't hold mail for the others.
 */
export interface HealthDoc {
  _id: string
  /** null on the aggregate doc, set on bucket docs. */
  senderDomain: string | null
  /** null on the aggregate doc, set on bucket docs. */
  kind: TemplateKind | null
  windowStartedAt: Date
  windowDurationMs: number
  counters: {
    sent: number
    delivered: number
    bounced: number
    hardBounced: number
    softBounced: number
    complained: number
    failedToSend: number
  }
  /**
   * Bounce/complaint rates are per send in the window; failureRate is failed
   * attempts over all attempts. Null when the window has no denominator yet.
   */
  rates: {
    bounceRate: number | null
    hardBounceRate: number | null
    complaintRate: number | null
    failureRate: number | null
  }
  status: HealthStatus
  trippedAt: Date | null
  trippedReason: string | null
  manuallyResumedAt: Date | null
  updatedAt: Date
}

export const HEALTH_AGG_ID = 'agg'

export function healthBucketId(senderDomain: string | null, kind: TemplateKind): string {
  return `d:${senderDomain ?? '_unknown'}|k:${kind}`
}

export type PostmasterReputation = 'HIGH' | 'MEDIUM' | 'LOW' | 'BAD' | 'REPUTATION_CATEGORY_UNSPECIFIED'

/**
 * One day's traffic stats for a domain from Google Postmaster Tools.
 * Stored per (domain, date) so we can chart trends.
 */
export interface PostmasterSnapshotDoc {
  _id?: ObjectId
  domain: string
  /** Reporting date in YYYY-MM-DD per Postmaster's stat day. */
  date: string
  domainReputation: PostmasterReputation | null
  ipReputations: Array<{ reputation: PostmasterReputation; ipCount: number }> | null
  userReportedSpamRatio: number | null
  spfSuccessRatio: number | null
  dkimSuccessRatio: number | null
  dmarcSuccessRatio: number | null
  outboundEncryptionRatio: number | null
  inboundEncryptionRatio: number | null
  deliveryErrors: Array<{ errorType: string; errorClass: string; errorRatio: number }> | null
  spammyFeedbackLoops: Array<{ id: string; spamRatio: number }> | null
  fetchedAt: Date
}

export interface MailTesterFeedback {
  category: string
  severity: 'info' | 'warning' | 'error'
  message: string
}

/**
 * Cached Mail-Tester deliverability score for a given (template content)
 * fingerprint. Operators don't burn a credit re-running on identical
 * content within cacheHours.
 */
export interface MailTesterScoreDoc {
  _id?: ObjectId
  templateSlug: string
  /** Hash of bodyHash + subject + fromEmail — the cache key. */
  contentKey: string
  checkId: string
  score: number
  feedback: MailTesterFeedback[]
  rawSummary: string | null
  fetchedAt: Date
  expiresAt: Date
}

export type { DmarcPolicy, DmarcAuthResult } from '../../shared/dmarc-types.js'
import type { DmarcPolicy, DmarcAuthResult } from '../../shared/dmarc-types.js'

/**
 * One DMARC RUA aggregate report. Receivers (Google, Yahoo, Microsoft, etc.)
 * email one per day per sending domain. We store one DmarcReportDoc per
 * incoming report, plus one DmarcFailureDoc per non-aligned record row.
 */
export interface DmarcReportDoc {
  _id?: ObjectId
  reportId: string
  /** Reporting org, e.g. 'google.com', 'enterprise.protection.outlook.com'. */
  orgName: string
  /** Reporter contact email from <report_metadata>. */
  email: string
  /** The domain we publish DMARC for, from <policy_published><domain>. */
  domain: string
  policyP: DmarcPolicy
  /** % of mail subject to the policy (1-100). */
  policyPct: number
  /** Activity window the report covers. */
  rangeStart: Date
  rangeEnd: Date
  /** Sum of <count> across all records. */
  totalMessages: number
  /** Messages that passed DMARC (DKIM aligned OR SPF aligned). */
  passCount: number
  failCount: number
  receivedAt: Date
  /** How the report arrived. Absent on rows ingested before 0.21. */
  via?: 'upload' | 'inbound'
}

/**
 * One alignment-failing source × day. Composite key `(sourceIp, domain, day)`
 * lets us roll up "this IP sent N misaligned messages over the past week."
 * Failures from multiple reports for the same key get counted once per
 * report (we de-dupe on reportId × sourceIp).
 */
export interface DmarcFailureDoc {
  _id?: ObjectId
  reportId: string
  domain: string
  sourceIp: string
  count: number
  headerFrom: string
  dkimResult: DmarcAuthResult
  spfResult: DmarcAuthResult
  dispositionApplied: 'none' | 'quarantine' | 'reject' | string
  /** YYYY-MM-DD bucket derived from the reporting window's mid-point. */
  day: string
  receivedAt: Date
}

/**
 * Operator-set DMARC source tag. Created/updated/deleted from the admin UI
 * so operators can mark "this IP is our SendGrid", "this is Hubspot", etc.
 * Merged with `MailerConfig.dmarc.knownSources` at read time — the config
 * version is read-only baseline, the collection is mutable runtime state.
 */
export interface DmarcSourceTagDoc {
  _id?: ObjectId
  ip: string
  label: string
  ignored: boolean
  setBy: string
  setAt: Date
}

export type SndsFilterResult = 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN'

/**
 * One row from a Microsoft SNDS data export covering a single activity
 * window for one sending IP. Stored unique per (ip, activityStart) so
 * historical windows accumulate without re-writing.
 */
export interface SndsSnapshotDoc {
  _id?: ObjectId
  ip: string
  activityStart: Date
  activityEnd: Date
  rcptCommands: number
  dataCommands: number
  messageRecipients: number
  filterResult: SndsFilterResult
  /** 0-1 fraction. SNDS reports as "<0.1%", "0.1-0.3%", etc; we store the upper bound. null when unknown. */
  complaintRate: number | null
  trapMessageCount: number
  sampleHelo: string | null
  sampleMailFrom: string | null
  fetchedAt: Date
}

export type DnsblResult = 'clean' | 'listed' | 'error'
export type DnsblTargetKind = 'domain' | 'ip'

/**
 * Latest DNSBL check result per (target, list). Replaced in-place on each run
 * so the collection stays small. History (if needed later) lives in audit_log.
 */
export interface DnsblCheckDoc {
  _id?: ObjectId
  /** Domain (e.g. `mkt.example.com`) or dotted-quad IP (e.g. `203.0.113.5`). */
  target: string
  targetKind: DnsblTargetKind
  /** DNS suffix queried (e.g. `dbl.spamhaus.org`). */
  list: string
  /** Display label for the UI (e.g. `Spamhaus DBL`). */
  listLabel: string
  result: DnsblResult
  /** A records returned by the lookup, when listed. */
  returnCodes: string[]
  /** When result is 'error', the message; otherwise null. */
  errorMessage: string | null
  runAt: Date
}

export interface ContactTagDoc {
  _id?: ObjectId
  externalId: string
  tag: string
  appliedBy: 'flow' | 'admin' | 'script' | 'import'
  appliedAt: Date
}

// ---------------------------------------------------------------------------
// Programs (0.21) — plans/15-programs.md §5.3
// ---------------------------------------------------------------------------

export interface ProgramDraft {
  definition: ProgramDefinition
  notes: string
  lastModifiedBy: string
  lastModifiedAt: Date
}

/**
 * `mailer_programs`. The published definition lives in `definition`; edits go
 * to `draft` until `publishProgram`. A program that was never published has
 * `version: 0` and `definition: null` and never ticks.
 */
export interface ProgramDoc {
  _id?: ObjectId
  slug: string
  /** Published definition; null until first publish. */
  definition: ProgramDefinition | null
  version: number
  enabled: boolean
  draft: ProgramDraft | null
  /** Entry-scan watermark: events with `occurredAt` after this are considered. */
  lastEntryScanAt: Date | null
  /** Facts-Changed scan watermark. */
  lastFactsScanAt: Date | null
  publishedAt: Date | null
  publishedBy: string | null
  createdAt: Date
  updatedAt: Date
}

/** `mailer_program_versions`: immutable snapshot per publish. */
export interface ProgramVersionDoc {
  _id?: ObjectId
  programId: ObjectId
  slug: string
  version: number
  definition: ProgramDefinition
  publishedAt: Date
  publishedBy: string
}

export interface ProgramRunActionState {
  status: ProgramActionStatus
  /** Accepted sends on the current ladder (holdout: simulated acceptances). */
  attempts: number
  /** Starts at 1; increments when a cooldown re-opens the ladder. */
  ladder: number
  lastSentAt: Date | null
  /** First time `satisfied` held. Never cleared. INVARIANT 21. */
  completedAt: Date | null
  exhaustedAt: Date | null
  cooldownUntil: Date | null
  /** Action version seen at the last tick. */
  version: number
}

/** `mailer_program_runs`: one per (programSlug, subjectId). */
export interface ProgramRunDoc {
  _id?: ObjectId
  programSlug: string
  /** Program version at the last tick (runs always use the latest published definition). */
  programVersion: number
  subjectId: string
  status: ProgramRunStatus
  arm: ProgramArm
  /** Keyed by action id. Actions added after entry appear on first evaluation. */
  actions: Record<string, ProgramRunActionState>
  /** Accepted sends since `lastEngagementAt`. Drives sunset. */
  unansweredAttempts: number
  lastEngagementAt: Date | null
  sunsetStage: 0 | 1 | 2
  /** True once the sunset ask send was accepted (or simulated in holdout). */
  sunsetAskSent: boolean
  /** Last accepted Program send to this subject (any action). Gap origin. */
  lastSentAt: Date | null
  /**
   * The decision whose sends have not all reached a terminal status. While
   * set, ticks are silent (`in-flight`).
   */
  inFlight: {
    decisionId: ObjectId
    actionId: string
    attempt: number
    sendIds: ObjectId[]
    at: Date
  } | null
  /** Idempotency for the attempt counter: the last decision that advanced it. */
  lastCountedDecisionId: ObjectId | null
  nextTickAt: Date
  /** Latest Facts Changed event that woke this run (0.21 PR4); a tick that sees it move re-ticks soon. */
  wakeRequestedAt?: Date | null
  lease: { until: Date; worker: string } | null
  enteredAt: Date
  /** `occurredAt` of the event that entered the run. Exit events must be later. */
  entryEventAt: Date
  completedAt: Date | null
  exitedAt: Date | null
  exitReason: string | null
  createdAt: Date
  updatedAt: Date
}

export type ProgramBlockedBy =
  | null
  | 'satisfied'
  | 'ineligible'
  | `requires:${string}`
  | 'exhausted'
  | 'cooldown'
  | 'hold'

export interface ProgramDecisionCandidate {
  actionId: string
  actionVersion: number
  priority: number
  eligible: boolean
  satisfied: boolean
  blockedBy: ProgramBlockedBy
  /** 1-based rank among unblocked candidates. Absent when blocked. */
  rank?: number
}

/** `mailer_program_decisions`: one per tick, silent ticks included. INVARIANT 23. */
export interface ProgramDecisionDoc {
  _id?: ObjectId
  runId: ObjectId
  programSlug: string
  programVersion: number
  subjectId: string
  arm: ProgramArm
  at: Date
  /** sha256 of the stable-JSON facts snapshot. */
  factsHash: string
  /** Inline when the stable JSON is under 4 KB. */
  facts: Facts | null
  candidates: ProgramDecisionCandidate[]
  chosen: string | null
  attempt: number | null
  reason: ProgramDecisionReason
  ranker: { name: 'priority'; version: 1 }
  selectionProb: 1
  explore: false
  sendIds: ObjectId[]
  /** Filled by the dispatch hook as the decision's sends resolve. */
  outcome: {
    status: 'sent' | 'deferred' | 'cancelled' | 'suppressed' | 'failed' | 'holdout'
    at: Date
    exitReason?: SendExitReason | null
    notBefore?: Date | null
  } | null
  /** What triggered the tick. */
  trigger: 'schedule' | 'entry' | 'facts_changed' | 'forced'
}

// ---------------------------------------------------------------------------
// Collection factory
// ---------------------------------------------------------------------------

/**
 * One DMARC Monitoring alert, keyed by `DmarcAlert.id`. An alert opens,
 * may be re-fired as `updated` or `reminder`, and resolves when its
 * condition is no longer detected. Fire decisions are guarded updates on
 * `lastFiredAt`, so two instances ticking together fire once.
 */
export interface DmarcAlertStateDoc {
  _id: string
  kind: DmarcAlertKind
  domain: string
  status: 'open' | 'resolved'
  severity: DmarcAlertSeverity
  title: string
  subjectKeys: string[]
  firstDetectedAt: Date
  lastDetectedAt: Date
  lastFiredAt: Date
  fireCount: number
  resolvedAt: Date | null
  lastAlert: DmarcAlert
  lastDelivery: DmarcAlertDelivery | null
}

/** Settings saved from the admin UI. One document; layered over `MailerConfig.dmarc`. */
export interface DmarcSettingsDoc {
  _id: 'settings'
  patch: DmarcSettingsPatch
  updatedBy: string
  updatedAt: Date
}

/** Latest DNS check per monitored domain. */
export interface DmarcDnsCheckDoc {
  _id: string
  result: DmarcDnsCheckResult
  checkedAt: Date
}

export interface Collections {
  subscriptions: Collection<SubscriptionDoc>
  leads: Collection<LeadDoc>
  events: Collection<EventDoc>
  flows: Collection<FlowDoc>
  flowVersions: Collection<FlowVersionDoc>
  flowRuns: Collection<FlowRunDoc>
  templates: Collection<TemplateDoc>
  templateVersions: Collection<TemplateVersionDoc>
  sends: Collection<SendDoc>
  suppressions: Collection<SuppressionDoc>
  broadcasts: Collection<BroadcastDoc>
  outbox: Collection<OutboxDoc>
  auditLog: Collection<AuditLogDoc>
  webhookEvents: Collection<WebhookEventDoc>
  health: Collection<HealthDoc>
  contactTags: Collection<ContactTagDoc>
  dnsblChecks: Collection<DnsblCheckDoc>
  postmasterSnapshots: Collection<PostmasterSnapshotDoc>
  sndsSnapshots: Collection<SndsSnapshotDoc>
  dmarcReports: Collection<DmarcReportDoc>
  dmarcFailures: Collection<DmarcFailureDoc>
  dmarcSourceTags: Collection<DmarcSourceTagDoc>
  mailTesterScores: Collection<MailTesterScoreDoc>
  programs: Collection<ProgramDoc>
  programVersions: Collection<ProgramVersionDoc>
  programRuns: Collection<ProgramRunDoc>
  programDecisions: Collection<ProgramDecisionDoc>
  contactLocks: Collection<ContactLockDoc>
  dmarcAlerts: Collection<DmarcAlertStateDoc>
  dmarcSettings: Collection<DmarcSettingsDoc>
  dmarcDnsChecks: Collection<DmarcDnsCheckDoc>
}

export function getCollections(db: Db, prefix = 'mailer_'): Collections {
  return {
    subscriptions: db.collection<SubscriptionDoc>(`${prefix}subscriptions`),
    leads: db.collection<LeadDoc>(`${prefix}leads`),
    events: db.collection<EventDoc>(`${prefix}events`),
    flows: db.collection<FlowDoc>(`${prefix}flows`),
    flowVersions: db.collection<FlowVersionDoc>(`${prefix}flow_versions`),
    flowRuns: db.collection<FlowRunDoc>(`${prefix}flow_runs`),
    templates: db.collection<TemplateDoc>(`${prefix}templates`),
    templateVersions: db.collection<TemplateVersionDoc>(`${prefix}template_versions`),
    sends: db.collection<SendDoc>(`${prefix}sends`),
    suppressions: db.collection<SuppressionDoc>(`${prefix}suppressions`),
    broadcasts: db.collection<BroadcastDoc>(`${prefix}broadcasts`),
    outbox: db.collection<OutboxDoc>(`${prefix}outbox`),
    auditLog: db.collection<AuditLogDoc>(`${prefix}audit_log`),
    webhookEvents: db.collection<WebhookEventDoc>(`${prefix}webhook_events`),
    health: db.collection<HealthDoc>(`${prefix}health`),
    contactTags: db.collection<ContactTagDoc>(`${prefix}contact_tags`),
    dnsblChecks: db.collection<DnsblCheckDoc>(`${prefix}dnsbl_checks`),
    postmasterSnapshots: db.collection<PostmasterSnapshotDoc>(`${prefix}postmaster_snapshots`),
    sndsSnapshots: db.collection<SndsSnapshotDoc>(`${prefix}snds_snapshots`),
    dmarcReports: db.collection<DmarcReportDoc>(`${prefix}dmarc_reports`),
    dmarcFailures: db.collection<DmarcFailureDoc>(`${prefix}dmarc_failures`),
    dmarcSourceTags: db.collection<DmarcSourceTagDoc>(`${prefix}dmarc_source_tags`),
    mailTesterScores: db.collection<MailTesterScoreDoc>(`${prefix}mail_tester_scores`),
    programs: db.collection<ProgramDoc>(`${prefix}programs`),
    programVersions: db.collection<ProgramVersionDoc>(`${prefix}program_versions`),
    programRuns: db.collection<ProgramRunDoc>(`${prefix}program_runs`),
    programDecisions: db.collection<ProgramDecisionDoc>(`${prefix}program_decisions`),
    contactLocks: db.collection<ContactLockDoc>(`${prefix}contact_locks`),
    dmarcAlerts: db.collection<DmarcAlertStateDoc>(`${prefix}dmarc_alerts`),
    dmarcSettings: db.collection<DmarcSettingsDoc>(`${prefix}dmarc_settings`),
    dmarcDnsChecks: db.collection<DmarcDnsCheckDoc>(`${prefix}dmarc_dns_checks`),
  }
}

// ---------------------------------------------------------------------------
// Index ensurer
// ---------------------------------------------------------------------------

/**
 * The 0.21 indexes on `mailer_sends`. On a large collection each build takes
 * a while, so `Mailer.init` builds them in the background (`ensureIndexes`
 * option `backgroundSends`), and `mailery doctor` tells hosts how to pre-build
 * them. `program: true` marks the ones only Programs need.
 */
export const SENDS_0_21_INDEXES: Array<{
  key: Record<string, 1 | -1>
  partialFilterExpression?: Record<string, unknown>
  why: string
  program: boolean
}> = [
  { key: { emailAtSend: 1, kind: 1, sentAt: -1 }, why: 'contact-policy history lookup', program: false },
  {
    key: { status: 1, notBefore: 1 },
    partialFilterExpression: { status: 'deferred' },
    why: 'deferred-send release',
    program: false,
  },
  {
    key: { 'program.runId': 1 },
    partialFilterExpression: { 'program.runId': { $exists: true } },
    why: 'sends of a Program run',
    program: true,
  },
  {
    key: { 'program.slug': 1, 'program.holdout': 1, 'program.actionId': 1, status: 1 },
    partialFilterExpression: { 'program.slug': { $exists: true } },
    why: 'per-program stats',
    program: true,
  },
]

export interface EnsureIndexesOptions {
  /**
   * Build the 0.21 `mailer_sends` indexes without awaiting them (a failure is
   * logged once). Everything else is awaited as before. Default false.
   */
  backgroundSends?: boolean
}

export async function ensureIndexes(db: Db, prefix = 'mailer_', opts: EnsureIndexesOptions = {}): Promise<void> {
  const c = getCollections(db, prefix)
  const toSpec = (x: (typeof SENDS_0_21_INDEXES)[number]) => ({
    key: x.key,
    ...(x.partialFilterExpression ? { partialFilterExpression: x.partialFilterExpression } : {}),
  })
  const sends21 = () => c.sends.createIndexes(SENDS_0_21_INDEXES.map(toSpec))
  if (opts.backgroundSends) {
    sends21().catch((err: any) => {
      console.warn(`mailery: building the 0.21 indexes on ${prefix}sends failed (will retry on next init): ${err?.message ?? err}`)
    })
  }

  await Promise.all([
    c.subscriptions.createIndexes([
      { key: { externalId: 1 }, unique: true },
      { key: { status: 1, unsubscribedAt: -1 } },
    ]),
    c.leads.createIndexes([
      { key: { email: 1 }, unique: true },
      { key: { status: 1, createdAt: -1 } },
    ]),
    c.events.createIndexes([
      { key: { dedupeKey: 1 }, unique: true },
      { key: { externalId: 1, occurredAt: -1 } },
      { key: { name: 1, occurredAt: -1 } },
      { key: { name: 1, createdAt: 1 } },
      { key: { externalId: 1, name: 1 } },
    ]),
    c.flows.createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { enabled: 1, 'trigger.type': 1, 'trigger.eventName': 1 } },
    ]),
    c.flowVersions.createIndexes([{ key: { flowId: 1, version: 1 }, unique: true }]),
    c.flowRuns.createIndexes([
      { key: { status: 1, nextActionAt: 1 } },
      { key: { externalId: 1, flowId: 1 } },
      { key: { flowId: 1, status: 1 } },
      {
        key: { flowId: 1, triggerDedupeKey: 1 },
        unique: true,
        partialFilterExpression: { triggerDedupeKey: { $type: 'string' } },
      },
    ]),
    c.templates.createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { tags: 1 } },
      { key: { kind: 1 } },
    ]),
    c.templateVersions.createIndexes([{ key: { templateId: 1, version: 1 }, unique: true }]),
    c.sends.createIndexes([
      { key: { dedupeKey: 1 }, unique: true },
      { key: { externalId: 1, sentAt: -1 } },
      { key: { templateId: 1, sentAt: -1 } },
      { key: { flowRunId: 1 }, sparse: true },
      { key: { broadcastId: 1 }, sparse: true },
      { key: { providerMessageId: 1 }, sparse: true },
      { key: { status: 1, queuedAt: 1 } },
      { key: { status: 1, updatedAt: 1 } },
    ]),
    opts.backgroundSends ? Promise.resolve() : sends21(),
    c.suppressions.createIndexes([
      { key: { email: 1, scope: 1 }, unique: true, partialFilterExpression: { email: { $type: 'string' } } },
      { key: { emailHash: 1 } },
      { key: { addedAt: -1 } },
    ]),
    c.broadcasts.createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { status: 1, scheduledAt: 1 } },
    ]),
    c.outbox.createIndexes([
      { key: { status: 1, enqueuedAt: 1 } },
      { key: { 'payload.dedupeKey': 1 }, unique: true },
    ]),
    c.auditLog.createIndexes([
      { key: { occurredAt: -1 } },
      { key: { 'resource.collection': 1, 'resource.id': 1, occurredAt: -1 } },
      { key: { actor: 1, occurredAt: -1 } },
    ]),
    c.webhookEvents.createIndexes([
      { key: { provider: 1, providerEventId: 1 }, unique: true },
      { key: { providerMessageId: 1 } },
      { key: { processed: 1, receivedAt: 1 } },
    ]),
    c.contactTags.createIndexes([
      { key: { externalId: 1, tag: 1 }, unique: true },
      { key: { tag: 1 } },
    ]),
    c.health.createIndexes([
      { key: { senderDomain: 1, kind: 1 } },
      { key: { status: 1 } },
      // setup-status reads the most-recently-touched health doc as a heartbeat.
      { key: { updatedAt: -1 } },
    ]),
    c.dnsblChecks.createIndexes([
      { key: { target: 1, list: 1 }, unique: true },
      // Supports the admin /dnsbl GET sort: result asc, then target asc, list asc.
      { key: { result: 1, target: 1, list: 1 } },
      // TTL — stale rows for targets the operator removed disappear after
      // 60 days without manual cleanup. The puller refreshes runAt on
      // every active target so existing targets stay indefinitely.
      { key: { runAt: 1 }, expireAfterSeconds: 60 * 24 * 60 * 60 },
    ]),
    c.postmasterSnapshots.createIndexes([
      { key: { domain: 1, date: 1 }, unique: true },
      { key: { domain: 1, fetchedAt: -1 } },
      { key: { domainReputation: 1 } },
    ]),
    c.sndsSnapshots.createIndexes([
      { key: { ip: 1, activityStart: 1 }, unique: true },
      { key: { ip: 1, fetchedAt: -1 } },
      { key: { filterResult: 1 } },
    ]),
    c.dmarcReports.createIndexes([
      { key: { reportId: 1, orgName: 1 }, unique: true },
      { key: { domain: 1, rangeEnd: -1 } },
      // Cross-domain "most recent reports" queries scan a lot without this.
      { key: { rangeEnd: -1 } },
      { key: { receivedAt: -1 } },
    ]),
    c.dmarcFailures.createIndexes([
      { key: { reportId: 1, sourceIp: 1 }, unique: true },
      // Per-domain top-N load in DMARC Monitoring evaluation (plans/18 §6.4).
      { key: { domain: 1, count: -1, receivedAt: 1 } },
      { key: { domain: 1, day: -1 } },
      { key: { sourceIp: 1, day: -1 } },
      { key: { receivedAt: 1 } }, // for retention pruning
    ]),
    c.dmarcSourceTags.createIndexes([
      { key: { ip: 1 }, unique: true },
    ]),
    c.dmarcAlerts.createIndexes([
      { key: { status: 1, lastDetectedAt: -1 } },
      { key: { domain: 1 } },
    ]),
    c.mailTesterScores.createIndexes([
      { key: { contentKey: 1 }, unique: true },
      { key: { templateSlug: 1, fetchedAt: -1 } },
      // TTL — Mongo auto-deletes expired scores so we never serve stale data.
      { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ]),
    c.programs.createIndexes([{ key: { slug: 1 }, unique: true }]),
    c.programVersions.createIndexes([{ key: { programId: 1, version: 1 }, unique: true }]),
    c.programRuns.createIndexes([
      { key: { programSlug: 1, subjectId: 1 }, unique: true },
      { key: { status: 1, nextTickAt: 1 } },
      { key: { programSlug: 1, status: 1 } },
      // Runs list (newest first); status / arm filters are served by the index above plus a bounded scan.
      { key: { programSlug: 1, enteredAt: -1 } },
    ]),
    c.programDecisions.createIndexes([
      { key: { runId: 1, at: -1 } },
      { key: { programSlug: 1, at: -1 } },
    ]),
    // 0.21 contact-policy mutex: abandoned locks clear themselves.
    c.contactLocks.createIndexes([{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }]),
  ])

  // One-shot migrations — run after indexes are in place so any DELETE
  // plan can use them. Idempotent at MongoDB level (returns 0 when
  // nothing is there).
  await c.health.deleteOne({ _id: 'singleton' as any }).catch(() => {})
}
