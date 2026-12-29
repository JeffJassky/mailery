/**
 * Mailer configuration shape. Required + optional surfaces with sane defaults.
 */

import type { Db, MongoClientOptions } from 'mongodb'
import type Handlebars from 'handlebars'
import type {
  CategoryDef,
  ContactAdapter,
  ContactPolicy,
  FactsAdapter,
  PreferencesConfig,
  MailProvider,
} from '../shared/types.js'
import type { QueueDriverConfig } from './queues/types.js'
import type { SenderDomainRegistry } from './templates/sender-domain.js'
import type { VarsAdapter } from './adapters/vars.js'
import type { DmarcAlert, DmarcAlertSettings } from '../shared/dmarc-types.js'

export type { SenderDomainConfig, SenderDomainRegistry } from './templates/sender-domain.js'

export interface RedisOptions {
  host?: string
  port?: number
  password?: string
  url?: string
  db?: number
  username?: string
  tls?: boolean
}

export interface DnsblListSpec {
  /** DNS suffix to query, e.g. `'dbl.spamhaus.org'`. */
  host: string
  /** Display label for the UI, e.g. `'Spamhaus DBL'`. */
  label: string
}

export interface DnsblConfig {
  /** Domain block lists (DBLs) — queried as `<domain>.<host>`. */
  domainLists?: DnsblListSpec[]
  /** IP block lists — queried as `<reversed-octets>.<host>`. */
  ipLists?: DnsblListSpec[]
  /** Dedicated sending IPs to check. Most operators on shared ESPs leave empty. */
  dedicatedIps?: string[]
  /** Hours between automatic runs. Default 24. Set to 0 to disable scheduled runs. */
  intervalHours?: number
  /**
   * Spamhaus Data Query Service key (free at spamhaus.com for low volume).
   * Spamhaus refuses queries that arrive through public or shared resolvers —
   * Google, Cloudflare, and cloud VPC resolvers such as AWS's — answering
   * 127.255.255.254 instead of a verdict. With a key, every `*.spamhaus.org`
   * list is queried as `<key>.<zone>.dq.spamhaus.net`, which answers from
   * anywhere. Rows and the UI keep the public list name; the key is never stored.
   */
  spamhausDqsKey?: string
}

export const DEFAULT_DOMAIN_DNSBL_LISTS: DnsblListSpec[] = [
  { host: 'dbl.spamhaus.org', label: 'Spamhaus DBL' },
  { host: 'multi.surbl.org', label: 'SURBL' },
  { host: 'multi.uribl.com', label: 'URIBL' },
]

export const DEFAULT_IP_DNSBL_LISTS: DnsblListSpec[] = [
  { host: 'zen.spamhaus.org', label: 'Spamhaus ZEN' },
  { host: 'b.barracudacentral.org', label: 'Barracuda' },
  { host: 'dnsbl.sorbs.net', label: 'SORBS' },
  { host: 'bl.spamcop.net', label: 'SpamCop' },
]

export interface MailTesterConfig {
  /** API key from your Mail-Tester paid plan. */
  apiKey: string
  /** Minimum score (0-10) below which publish is blocked. Default 8.0. */
  minScore?: number
  /**
   * When true, publishing content that has no cached score is blocked too —
   * the operator must run a deliverability check for that exact content first.
   * Default false, which only blocks content already known to score below
   * `minScore`; in that mode any edit (even whitespace) changes the content
   * key, misses the cache, and publishes freely.
   */
  requireScore?: boolean
  /**
   * How long a successful score remains cached for the same content. Default 24.
   * Re-publishing the same body within the window does not burn a credit.
   */
  cacheHours?: number
  /** API base URL. Defaults to `https://mail-tester.com/api`. Override for staging or alternate provider. */
  baseUrl?: string
}

export interface DmarcSourceTag {
  /** Source IP, e.g. `'149.72.45.10'`. */
  ip: string
  /** Operator-provided label, e.g. `'SendGrid (transactional)'` or `'Hubspot'`. */
  label: string
  /** When true, ignore failures from this source in the alignment-trend headline. */
  ignored?: boolean
}

export interface DmarcConfig {
  /**
   * Operator-tagged sources. After RUA reports start arriving, the operator
   * marks each source IP as known/legit (with a label) or rogue. Tagged
   * sources are excluded from the headline failure count, surfacing only
   * unknown senders.
   */
  knownSources?: DmarcSourceTag[]
  /**
   * How many days of failure rows to retain. Default 90. Older rows are
   * trimmed by the daily tick to keep the collection bounded.
   */
  retentionDays?: number
  /**
   * Alert thresholds. Baseline only: values saved in the admin UI
   * (DMARC Monitoring → Settings) override these. Defaults in
   * `DMARC_SETTINGS_DEFAULTS`.
   */
  alerts?: Partial<DmarcAlertSettings>
  /** The rua= mailbox reports are sent to. Checked against each domain's DMARC record. */
  reportAddress?: string
  /** Domains to monitor in addition to `senderDomains` and the From defaults. */
  extraDomains?: string[]
  /** Domains to leave out of DNS checks and alerts. */
  ignoredDomains?: string[]
  /** Absolute URL of the admin UI's DMARC screen; copied into every alert. */
  adminUrl?: string
}

export interface SndsConfig {
  /**
   * SNDS automated-access key. Obtained per-account from the SNDS portal at
   * https://sendersupport.olc.protection.outlook.com/snds/ once each
   * sending IP has been added and verified.
   */
  accessKey: string
  /**
   * Optional IP filter — when set, only rows for these IPs are persisted.
   * Useful when an SNDS account covers a wider IP pool than this mailery
   * deployment uses. Defaults to keeping all rows the API returns.
   */
  ips?: string[]
  /** Hours between automatic pulls. Default 24. Set to 0 to disable scheduled pulls. */
  intervalHours?: number
}

export interface PostmasterConfig {
  /** OAuth client ID from a Google Cloud project with Postmaster Tools API enabled. */
  clientId: string
  clientSecret: string
  /**
   * A refresh token obtained via the OAuth consent flow with scope
   * `https://www.googleapis.com/auth/postmaster.readonly` for the user that
   * verified the domain(s) in Postmaster Tools. See
   * docs/guide/deliverability.md → "Google Postmaster Tools" for the
   * one-time setup procedure.
   */
  refreshToken: string
  /**
   * Domains to pull data for. When omitted, mailery uses every domain from the
   * senderDomains registry plus the From defaults. Each must be verified in
   * Postmaster Tools under the same Google account.
   */
  domains?: string[]
  /** Hours between automatic pulls. Default 24. Set to 0 to disable scheduled pulls. */
  intervalHours?: number
}

export interface CircuitBreakerThresholds {
  /** Trip when last-hour hard-bounce rate >= this percent (e.g. 2 = 2%). */
  hardBounceRatePctTrip: number
  complaintRatePctTrip: number
  combinedBounceRatePctTrip: number
  failedToSendRatePctDegrade: number
  windowMinutes: number
  minSendsBeforeEval: number
}

/**
 * Automatic stop rules for one broadcast. A breach pauses the broadcast
 * (`pauseReason.code: 'stop_rule'`): no more enqueues, and its queued sends
 * are held until an explicit resume. Rates are measured over the
 * broadcast's sends with a known outcome (delivered or bounced) and only
 * once `minSample` of them are in. A breach is `rate > threshold`.
 */
export interface BroadcastStopRules {
  /** Default true. */
  enabled: boolean
  /** Hard bounces, % of outcomes. Default 2. */
  hardBounceRatePct: number
  /** Complaints (spam reports), % of outcomes. Default 0.1. */
  complaintRatePct: number
  /** Unsubscribes attributed to the broadcast, % of outcomes. Default 1. */
  unsubscribeRatePct: number
  /** Outcomes required before any rule is evaluated. Default 100. */
  minSample: number
}

export interface BotFilterConfig {
  /**
   * User agents matching this pattern are treated as automated. Applied to
   * recorded open and click user agents alike.
   *
   * Default: `/Mimecast|SafeLinks|proofpoint|HeadlessChrome|Googlebot|bingbot/i`
   * (`DEFAULT_BOT_UA_RE`). Replace it to cover your own corporate scanners;
   * extend rather than replace if you want to keep the built-ins.
   */
  userAgentPattern?: RegExp
  /**
   * Opens recorded within this many milliseconds of the send being queued are
   * treated as automated regardless of user agent — corporate scanners and
   * gateway prefetchers fetch the pixel within seconds of delivery, and a
   * human cannot.
   *
   * Default `0` — disabled. It is off by default because it is a heuristic
   * with a real false-positive tail (a recipient already reading their inbox
   * when the mail lands) and because enabling it silently changes the counts
   * every existing flow branches on. `10000` (10s) is the value worth trying
   * first if your open counts look implausible.
   */
  minOpenDelayMs?: number
}

/**
 * A MongoDB connection mailery opens itself, on its own driver: `Mailer.init`
 * connects, and `mailer.stop()` closes it. For hosts whose code is on another
 * `mongodb` major (every Mongoose 8 app bundles driver 6), where sharing a
 * `Db` is not possible.
 */
export interface MailerMongoConnection {
  uri: string
  /** Database name. Defaults to the one named in `uri`. */
  dbName?: string
  clientOptions?: MongoClientOptions
}

/**
 * Builds the contact adapter on the database mailery connected to. Use it with
 * `mongo`, when the host has no `Db` of its own to hand the adapter:
 * `adapter: (db) => new MongoContactAdapter({ db, collection: 'users' })`.
 */
export type ContactAdapterFactory = (db: Db) => ContactAdapter

export interface MailerConfig {
  // ---- Storage --------------------------------------------------------------
  /** An open database on the host's own client. Give exactly one of `db` or `mongo`. */
  db?: Db
  /** A connection mailery opens and owns. Give exactly one of `db` or `mongo`. */
  mongo?: MailerMongoConnection
  collectionPrefix?: string
  adapter: ContactAdapter | ContactAdapterFactory
  /**
   * Optional host-provided template variables. `resolve(contact)` runs at
   * send/preview/test render time; its result is merged into the template
   * context root (schema key `user` → `{{user.name}}`). The zod schema
   * drives admin-editor autocomplete and the `unknown_variable` lint rule.
   * Build one with `defineVars({ schema, resolve })`.
   */
  varsAdapter?: VarsAdapter<any>

  // ---- Queue ----------------------------------------------------------------
  /**
   * Queue driver selection. One of:
   *   - `{ driver: 'bull', redis: ... }` — BullMQ (default for prod; requires Redis)
   *   - `{ driver: 'agenda' }` — @hokify/agenda using this Mongo (no Redis required, single-process)
   *   - `{ driver: 'noop' }` — no background workers (tests, synchronous-only hosts)
   */
  queue: QueueDriverConfig

  // ---- Providers ------------------------------------------------------------
  providers: Record<string, MailProvider>
  defaultProvider: string
  defaultTransactionalProvider?: string

  // ---- Identity / URLs ------------------------------------------------------
  publicUrl: string
  unsubscribeSecret: string
  senderAddress?: string
  fromDefaults?: { name: string; email: string }
  transactionalFromDefaults?: { name: string; email: string }
  /**
   * Optional registry of sender domains by kind. When set, mailery enforces at
   * template publish time that a template's `fromEmail` domain is declared and
   * matches the template's `kind`. Used to keep marketing reputation isolated
   * from transactional reputation by sending from separate verified domains.
   *
   * Domains are case-insensitive. If unset, no enforcement happens.
   */
  senderDomains?: SenderDomainRegistry
  /**
   * Hosts the linter treats as your own for the `offdomain_links` warning,
   * on top of the From domain and `publicUrl`'s host. Set it when the product
   * lives on a different domain than the sending identity (`app.example.com`
   * mailed from `hello@example-mail.com`), so a body that links to the
   * product is not reported as pointing away from the sender.
   */
  linkDomains?: string[]

  // ---- Compliance -----------------------------------------------------------
  requireDoubleOptIn?: boolean
  unsubscribeTokenLifetimeDays?: number
  transactionalRespectUnsubscribe?: boolean
  /**
   * Absolute path to the pending-unsubscribe journal (INVARIANT 8).
   *
   * When `POST /m/unsub/:token` cannot reach Mongo, the opt-out is appended
   * here as JSONL and replayed by the tick drain
   * (`drainPendingUnsubscribes`). The file is created 0600 inside a 0700
   * directory and opened `O_NOFOLLOW`.
   *
   * **There is no default, and that is deliberate.** The journal holds
   * recipient email addresses in plaintext outside the database, and a library
   * mounted into an unknown host cannot pick a directory that is at once
   * writable, durable and private — which is how the previous default ended up
   * being `/tmp` (world-writable, wiped on reboot, and never read back).
   *
   * With this unset the endpoint answers **503** when Mongo is unreachable,
   * rather than promising an unsubscribe it has nowhere to record. Set it to a
   * durable, private, node-local path to get the journal instead — e.g.
   * `/var/lib/mailery/pending-unsubs.jsonl` (systemd: `StateDirectory=mailery`).
   *
   * Must not be on a shared network filesystem: claiming a batch relies on
   * `rename` being atomic within the directory.
   */
  pendingUnsubsPath?: string
  /**
   * How long `POST /m/unsub/:token` waits for the Mongo write before falling
   * back to the journal. Default 5000ms.
   *
   * The tension is INVARIANT 8's own: the response must be fast (clients are
   * impatient, providers retry) *and* must not claim an unsubscribe that was
   * never recorded. A healthy write is sub-millisecond, so this budget is only
   * ever spent during an outage, and spending it is what makes the difference
   * between a truthful 200 and a lie.
   */
  unsubscribeWriteTimeoutMs?: number
  /** Slug of the transactional template sent for DOI confirmation. Defaults to 'doi-confirmation'. */
  doiTemplateSlug?: string
  /** How long the DOI token stays valid. Default 7 days. */
  doiTokenLifetimeDays?: number

  // ---- Circuit breaker ------------------------------------------------------
  circuitBreaker?: Partial<CircuitBreakerThresholds>

  // ---- DNSBL monitoring -----------------------------------------------------
  /**
   * Daily DNS-based block-list checks on sender domains and (optionally) any
   * dedicated sending IPs. Results surface in setup-status and on the Health
   * screen. No external API needed — plain DNS lookups.
   */
  dnsbl?: DnsblConfig

  // ---- Google Postmaster Tools ---------------------------------------------
  /**
   * Pulls daily reputation tiers + spam ratio + auth pass rates from Google
   * Postmaster Tools. Trips the (domain × marketing) circuit breaker when a
   * domain falls to reputation `BAD`. Only meaningful at >100/day to Gmail.
   */
  postmaster?: PostmasterConfig

  // ---- Microsoft SNDS ------------------------------------------------------
  /**
   * Pulls daily Outlook/Hotmail/Live IP reputation from Microsoft's Smart
   * Network Data Services. IP-level rather than domain-level — only useful
   * if you send from a dedicated IP. Visibility-only: RED filter results
   * surface as a setup-status error, no auto-trip.
   */
  snds?: SndsConfig

  // ---- Mail-Tester deliverability check ------------------------------------
  /**
   * Optional Mail-Tester integration. When set, the template editor exposes
   * a "Run deliverability check" button that sends a copy of the rendered
   * draft to a Mail-Tester address and polls for a score (0-10) covering
   * SpamAssassin verdict, auth alignment, content red flags, and link
   * reputation. Score < minScore blocks publish until re-run or overridden.
   */
  mailTester?: MailTesterConfig

  // ---- DMARC aggregate report ingestion ------------------------------------
  /**
   * DMARC RUA aggregate reports tell you who is sending mail that claims to
   * be from your domain — both legitimate sources and spoofers. Mailery
   * decompresses, parses, and surfaces alignment failures + unknown senders.
   *
   * Two ways in:
   *   - the operator uploads attachments in the admin UI
   *     (`POST /admin/mailer/api/dmarc/upload`, behind your admin guard)
   *   - the inbound webhook, for SendGrid Inbound Parse and friends:
   *     `createPublicRouter(mailer, { dmarcInbound: { secret } })`. Off unless
   *     that secret is set. Do **not** point Inbound Parse at the admin
   *     upload route — it sits behind the host's `requireAdmin` guard, which
   *     Inbound Parse cannot satisfy. (Versions before 0.15 recommended
   *     exactly that, and it never worked.)
   */
  dmarc?: DmarcConfig

  // ---- Broadcast safety + throughput ---------------------------------------
  broadcastConfirmationThreshold?: number
  broadcastEnqueueBatchSize?: number
  broadcastEnqueueMaxWaiting?: number
  /**
   * Defaults for every broadcast's automatic stop rules; a broadcast can
   * override any of them (`stopRules` on create/patch/resume). See
   * `BroadcastStopRules`.
   */
  broadcastStopRules?: Partial<BroadcastStopRules>

  // ---- Worker behavior ------------------------------------------------------
  workerless?: boolean
  tickIntervalSeconds?: number
  sendConcurrency?: number
  sendRatePerSecond?: number
  softBouncePromotionThreshold?: number
  softBouncePromotionWindowDays?: number
  webhookRetryAttempts?: number
  sendRetryAttempts?: number
  /**
   * Longest a flow `wait_until` step sleeps before re-reading its date fact
   * (plans/19). A date moved later is followed at the next wake whatever this
   * is; a date moved EARLIER is noticed at most this many hours late. Finite,
   * at least 1. Default 24.
   */
  flowWaitUntilRecheckHours?: number

  // ---- Tracking -------------------------------------------------------------
  trackOpens?: boolean
  trackClicks?: boolean
  storeTrackingIp?: boolean
  storeRenderedBody?: boolean
  /**
   * Reject `/m/open` and `/m/click` hits that carry no signature.
   *
   * Default `false` — grace mode. Newly rendered mail is always signed; this
   * flag only decides what happens to the *unsigned* URLs sitting in mail that
   * was already delivered. In grace mode they are still counted and each one is
   * logged (`mailery: unsigned tracking URL accepted`) so the operator can watch
   * the legacy rate fall to zero and then flip this to `true`.
   *
   * A signature that is *present but wrong* is always rejected, in both modes.
   */
  requireSignedTrackingUrls?: boolean
  /**
   * How long a tracking URL stays valid, in days, measured from the send's
   * `queuedAt`. Default `0` — never expires.
   *
   * Never-expire is the right default: an email sits in an inbox for years and
   * a legitimate open six months later is real data, not an attack. The
   * signature already proves the caller was handed the URL. Operators with a
   * data-retention policy can set a window; because the deadline is derived
   * from the send row rather than baked into the token, changing this value
   * takes effect immediately for already-delivered mail and costs no URL bytes.
   */
  trackingUrlLifetimeDays?: number
  /**
   * Tuning for `hasOpenedExcludingBots` / `hasClickedExcludingBots` /
   * `openedAtLeastN` / `clickedAtLeastN`. See `BotFilterConfig`.
   */
  botFilter?: BotFilterConfig

  // ---- Hooks ----------------------------------------------------------------
  getAdminActor?: (req: any) => string
  onCircuitBreakerTrip?: (info: { reason: string; rates: Record<string, number | null> }) => Promise<void> | void
  onSendFailure?: (info: { send: any; error: Error }) => Promise<void> | void
  /**
   * Called when a broadcast is paused by a stop rule, the circuit breaker, a
   * reached cap, or an operator. Alerting belongs here: a stop-rule pause
   * waits for a human.
   */
  onBroadcastPaused?: (info: {
    broadcastId: string
    slug: string
    reason: { code: string; message: string; at: Date; details?: Record<string, unknown> }
    heldSends: number
  }) => Promise<void> | void
  /**
   * DMARC Monitoring alerts: unknown or known senders failing, pass rate
   * dropping, reports stopping, a domain ready for a stricter policy, DNS
   * problems. Fires on `opened`, `updated`, `reminder` and `resolved`; one
   * call per domain and kind, never per IP. `alert.text` is ready to post
   * to Slack or email as is. Failures are swallowed and recorded on the
   * alert's `lastDelivery`.
   */
  onDmarcAlert?: (alert: DmarcAlert) => Promise<void> | void
  handlebarsHelpers?: Record<string, Handlebars.HelperDelegate>

  // ---- 0.21: categories, contact policy, programs ---------------------------
  // Every key below is optional and off by default. With none of them set,
  // 0.21 behaves exactly as 0.20 (test/upgrade/zero-config.test.ts).

  /**
   * Marketing categories a recipient can opt out of independently. Declaring
   * at least one turns `GET /unsub/:token` into the preference page.
   * Validated at init: ids unique, match `CATEGORY_ID_RE`, `defaultOptIn` not
   * false.
   */
  categories?: CategoryDef[]
  /** Cross-system send rules. Unset → no-op. See `ContactPolicy`. */
  contactPolicy?: ContactPolicy
  /** Host facts + recipients for Programs. Required before a program can be enabled. */
  factsAdapter?: FactsAdapter
  programs?: ProgramsConfig
  /** Preference-page options (plans/17 F3). Unset → defaults; `pauseDays: []` hides the pause control. */
  preferences?: PreferencesConfig
}

export interface ProgramsConfig {
  /** Max runs ticked per mailer tick. Default 200. */
  batchSize?: number
  /** Lease length for one run's tick. Default 60_000. A crashed worker's lease expires after this. */
  leaseMs?: number
  /** Delete decision rows older than this. Default null (keep forever). */
  decisionRetentionDays?: number | null
}

/** Category ids: lowercase dotted/kebab slug, 1–64 chars, e.g. `lifecycle.onboarding`. */
export const CATEGORY_ID_RE = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?)*$/

/**
 * Init-time checks for the 0.21 config keys. Throw with every problem listed;
 * no-ops when the keys are unset. Called from `Mailer.init` before storage
 * opens, beside the provider checks.
 */
export function assertValidCategories(categories: CategoryDef[] | undefined): void {
  if (!categories) return
  const problems: string[] = []
  const seen = new Set<string>()
  for (const [i, c] of categories.entries()) {
    if (!c || typeof c.id !== 'string' || c.id.length > 64 || !CATEGORY_ID_RE.test(c.id)) {
      problems.push(`categories[${i}].id ${JSON.stringify(c?.id)} must be a lowercase dotted slug (≤ 64 chars)`)
    } else if (seen.has(c.id)) {
      problems.push(`categories[${i}].id "${c.id}" is declared twice`)
    } else {
      seen.add(c.id)
    }
    if (!c?.label || typeof c.label !== 'string') problems.push(`categories[${i}].label is required`)
    if ((c as { defaultOptIn?: unknown })?.defaultOptIn === false) {
      problems.push(`categories[${i}].defaultOptIn: false is not supported in 0.21 (opt-out categories only)`)
    }
  }
  if (problems.length) throw new Error(`MailerConfig.categories is invalid:\n  - ${problems.join('\n  - ')}`)
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** 'YYYY-MM-DD' that is a real calendar date. */
function isCalendarDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, mo, d] = v.split('-').map(Number) as [number, number, number]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

export function assertValidContactPolicy(policy: ContactPolicy | undefined): void {
  if (!policy) return
  const problems: string[] = []
  const m = policy.marketing
  const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0
  if (m) {
    if (m.minGapHours !== undefined && !positive(m.minGapHours)) problems.push('marketing.minGapHours must be > 0')
    if (m.maxPerRollingDays !== undefined) {
      if (!positive(m.maxPerRollingDays.days)) problems.push('marketing.maxPerRollingDays.days must be > 0')
      if (!Number.isInteger(m.maxPerRollingDays.count) || m.maxPerRollingDays.count < 1) {
        problems.push('marketing.maxPerRollingDays.count must be an integer ≥ 1')
      }
    }
    if (m.quietHours !== undefined) {
      if (!HHMM_RE.test(m.quietHours.start) || !HHMM_RE.test(m.quietHours.end)) {
        problems.push('marketing.quietHours start/end must be HH:mm')
      } else if (m.quietHours.start === m.quietHours.end) {
        problems.push('marketing.quietHours start and end must differ')
      }
    }
    if (m.quietAfterActivity !== undefined) {
      const q = m.quietAfterActivity
      if (!positive(q.hours)) problems.push('marketing.quietAfterActivity.hours must be > 0')
      if (q.maxHoldHours !== undefined && !positive(q.maxHoldHours)) problems.push('marketing.quietAfterActivity.maxHoldHours must be > 0')
      if (typeof q.lastActiveAt !== 'function') problems.push('marketing.quietAfterActivity.lastActiveAt must be a function')
    }
    if (m.defaultTimezone !== undefined && !isValidTimeZone(m.defaultTimezone)) {
      problems.push(`marketing.defaultTimezone "${m.defaultTimezone}" is not an IANA zone`)
    }
    if (m.deferral !== undefined && !positive(m.deferral.maxHours)) problems.push('marketing.deferral.maxHours must be > 0')
    if (m.blackoutDates !== undefined) {
      const dates: unknown = m.blackoutDates
      if (!Array.isArray(dates)) {
        problems.push('marketing.blackoutDates must be an array')
      } else {
        if (dates.length > 50) problems.push('marketing.blackoutDates has at most 50 entries')
        dates.forEach((r: any, i: number) => {
          const at = `marketing.blackoutDates[${i}]`
          if (!r || typeof r !== 'object') {
            problems.push(`${at} must be an object with from and to`)
            return
          }
          const fromOk = isCalendarDate(r.from)
          const toOk = isCalendarDate(r.to)
          if (!fromOk) problems.push(`${at}.from must be YYYY-MM-DD`)
          if (!toOk) problems.push(`${at}.to must be YYYY-MM-DD`)
          if (fromOk && toOk && r.from > r.to) problems.push(`${at}: from must not be after to`)
          if (r.label !== undefined && (typeof r.label !== 'string' || r.label.length > 64)) {
            problems.push(`${at}.label must be at most 64 characters`)
          }
        })
      }
    }
  }
  if (policy.sourcePriority !== undefined) {
    const allowed = new Set(['transactional', 'flow', 'broadcast', 'program', 'oneoff'])
    const bad = policy.sourcePriority.filter((x) => !allowed.has(x))
    if (bad.length) problems.push(`sourcePriority has unknown origins: ${bad.join(', ')}`)
    if (new Set(policy.sourcePriority).size !== policy.sourcePriority.length) problems.push('sourcePriority has duplicates')
  }
  if (problems.length) throw new Error(`MailerConfig.contactPolicy is invalid:\n  - ${problems.join('\n  - ')}`)
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export const PROGRAMS_DEFAULTS = {
  batchSize: 200,
  leaseMs: 60_000,
  decisionRetentionDays: null as number | null,
}

export const PREFERENCES_DEFAULTS = {
  pauseDays: [7, 14, 30] as readonly number[],
}

/**
 * Init-time check for `MailerConfig.preferences` (plans/17 F3): every
 * `pauseDays` entry an integer 1–365, no duplicates. Throws listing every problem.
 */
export function assertValidPreferences(prefs: PreferencesConfig | undefined): void {
  if (!prefs || prefs.pauseDays === undefined) return
  const problems: string[] = []
  if (!Array.isArray(prefs.pauseDays)) {
    problems.push('pauseDays must be an array')
  } else {
    const seen = new Set<number>()
    prefs.pauseDays.forEach((d, i) => {
      if (!Number.isInteger(d) || d < 1 || d > 365) {
        problems.push(`pauseDays[${i}] must be an integer from 1 to 365 (got ${JSON.stringify(d)})`)
      } else if (seen.has(d)) {
        problems.push(`pauseDays[${i}] (${d}) is listed twice`)
      } else {
        seen.add(d)
      }
    })
  }
  if (problems.length) throw new Error(`MailerConfig.preferences is invalid:\n  - ${problems.join('\n  - ')}`)
}

/**
 * Init-time check for `MailerConfig.flowWaitUntilRecheckHours` (plans/19):
 * finite and at least 1 when set. Throws rather than clamps, like the other
 * config validators, so a typo is loud.
 */
export function assertValidFlowWaitUntilRecheckHours(hours: number | undefined): void {
  if (hours === undefined) return
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 1) {
    throw new Error(
      `MailerConfig.flowWaitUntilRecheckHours must be a finite number of at least 1 (got ${JSON.stringify(hours)})`,
    )
  }
}

export const CONTACT_POLICY_DEFAULTS = {
  deferralMaxHours: 72,
  activityMaxHoldHours: 24,
  sourcePriority: ['transactional', 'flow', 'oneoff', 'broadcast', 'program'] as const,
}

export type ResolvedConfig = Required<
  Pick<
    MailerConfig,
    | 'collectionPrefix'
    | 'requireDoubleOptIn'
    | 'unsubscribeTokenLifetimeDays'
    | 'transactionalRespectUnsubscribe'
    | 'unsubscribeWriteTimeoutMs'
    | 'doiTemplateSlug'
    | 'doiTokenLifetimeDays'
    | 'broadcastConfirmationThreshold'
    | 'broadcastEnqueueBatchSize'
    | 'broadcastEnqueueMaxWaiting'
    | 'workerless'
    | 'tickIntervalSeconds'
    | 'sendConcurrency'
    | 'sendRatePerSecond'
    | 'softBouncePromotionThreshold'
    | 'softBouncePromotionWindowDays'
    | 'webhookRetryAttempts'
    | 'sendRetryAttempts'
    | 'flowWaitUntilRecheckHours'
    | 'trackOpens'
    | 'trackClicks'
    | 'storeTrackingIp'
    | 'storeRenderedBody'
    | 'requireSignedTrackingUrls'
    | 'trackingUrlLifetimeDays'
  >
> & {
  circuitBreaker: CircuitBreakerThresholds
  broadcastStopRules: BroadcastStopRules
} & StorageResolvedConfig

/** `MailerConfig` once `Mailer.init` has opened storage: one `db`, one built adapter. */
export type StorageResolvedConfig = Omit<MailerConfig, 'db' | 'mongo' | 'adapter'> & {
  db: Db
  adapter: ContactAdapter
}

export const DEFAULTS = {
  collectionPrefix: 'mailer_',
  requireDoubleOptIn: false,
  unsubscribeTokenLifetimeDays: 90,
  transactionalRespectUnsubscribe: false,
  unsubscribeWriteTimeoutMs: 5000,
  doiTemplateSlug: 'doi-confirmation',
  doiTokenLifetimeDays: 7,
  broadcastConfirmationThreshold: 1000,
  broadcastEnqueueBatchSize: 1000,
  broadcastEnqueueMaxWaiting: 5000,
  workerless: false,
  tickIntervalSeconds: 60,
  sendConcurrency: 5,
  sendRatePerSecond: 10,
  softBouncePromotionThreshold: 3,
  softBouncePromotionWindowDays: 30,
  webhookRetryAttempts: 3,
  sendRetryAttempts: 4,
  flowWaitUntilRecheckHours: 24,
  trackOpens: true,
  trackClicks: true,
  storeTrackingIp: false,
  storeRenderedBody: false,
  requireSignedTrackingUrls: false,
  trackingUrlLifetimeDays: 0,
} as const

export const CIRCUIT_BREAKER_DEFAULTS: CircuitBreakerThresholds = {
  hardBounceRatePctTrip: 2,
  complaintRatePctTrip: 0.3,
  combinedBounceRatePctTrip: 5,
  failedToSendRatePctDegrade: 10,
  windowMinutes: 60,
  minSendsBeforeEval: 100,
}

export const BROADCAST_STOP_RULE_DEFAULTS: BroadcastStopRules = {
  enabled: true,
  hardBounceRatePct: 2,
  complaintRatePct: 0.1,
  unsubscribeRatePct: 1,
  minSample: 100,
}

export function resolveConfig(c: StorageResolvedConfig): ResolvedConfig {
  return {
    ...c,
    collectionPrefix: c.collectionPrefix ?? DEFAULTS.collectionPrefix,
    requireDoubleOptIn: c.requireDoubleOptIn ?? DEFAULTS.requireDoubleOptIn,
    unsubscribeTokenLifetimeDays: c.unsubscribeTokenLifetimeDays ?? DEFAULTS.unsubscribeTokenLifetimeDays,
    transactionalRespectUnsubscribe: c.transactionalRespectUnsubscribe ?? DEFAULTS.transactionalRespectUnsubscribe,
    unsubscribeWriteTimeoutMs: c.unsubscribeWriteTimeoutMs ?? DEFAULTS.unsubscribeWriteTimeoutMs,
    doiTemplateSlug: c.doiTemplateSlug ?? DEFAULTS.doiTemplateSlug,
    doiTokenLifetimeDays: c.doiTokenLifetimeDays ?? DEFAULTS.doiTokenLifetimeDays,
    broadcastConfirmationThreshold: c.broadcastConfirmationThreshold ?? DEFAULTS.broadcastConfirmationThreshold,
    broadcastEnqueueBatchSize: c.broadcastEnqueueBatchSize ?? DEFAULTS.broadcastEnqueueBatchSize,
    broadcastEnqueueMaxWaiting: c.broadcastEnqueueMaxWaiting ?? DEFAULTS.broadcastEnqueueMaxWaiting,
    workerless: c.workerless ?? DEFAULTS.workerless,
    tickIntervalSeconds: c.tickIntervalSeconds ?? DEFAULTS.tickIntervalSeconds,
    sendConcurrency: c.sendConcurrency ?? DEFAULTS.sendConcurrency,
    sendRatePerSecond: c.sendRatePerSecond ?? DEFAULTS.sendRatePerSecond,
    softBouncePromotionThreshold: c.softBouncePromotionThreshold ?? DEFAULTS.softBouncePromotionThreshold,
    softBouncePromotionWindowDays: c.softBouncePromotionWindowDays ?? DEFAULTS.softBouncePromotionWindowDays,
    webhookRetryAttempts: c.webhookRetryAttempts ?? DEFAULTS.webhookRetryAttempts,
    sendRetryAttempts: c.sendRetryAttempts ?? DEFAULTS.sendRetryAttempts,
    flowWaitUntilRecheckHours: c.flowWaitUntilRecheckHours ?? DEFAULTS.flowWaitUntilRecheckHours,
    trackOpens: c.trackOpens ?? DEFAULTS.trackOpens,
    trackClicks: c.trackClicks ?? DEFAULTS.trackClicks,
    storeTrackingIp: c.storeTrackingIp ?? DEFAULTS.storeTrackingIp,
    storeRenderedBody: c.storeRenderedBody ?? DEFAULTS.storeRenderedBody,
    requireSignedTrackingUrls: c.requireSignedTrackingUrls ?? DEFAULTS.requireSignedTrackingUrls,
    trackingUrlLifetimeDays: c.trackingUrlLifetimeDays ?? DEFAULTS.trackingUrlLifetimeDays,
    circuitBreaker: { ...CIRCUIT_BREAKER_DEFAULTS, ...(c.circuitBreaker ?? {}) },
    broadcastStopRules: { ...BROADCAST_STOP_RULE_DEFAULTS, ...(c.broadcastStopRules ?? {}) },
  }
}
