/**
 * Contact policy: `quietAfterActivity`. Pure vectors first, then the stage in
 * `dispatchSend` against a real database, for a one-off and for a Program.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { ObjectId } from 'mongodb'

import { assertValidContactPolicy } from '../../src/server/config.js'
import { decideContactPolicy, releaseDueDeferredSends, type ContactPolicyInput } from '../../src/server/runner/contact-policy.js'
import { dispatchSend } from '../../src/server/runner/send.js'
import { tickProgram } from '../../src/testing/index.js'
import type { ContactPolicy } from '../../src/shared/types.js'
import { advance, HOUR, MINUTE, restoreClock } from '../matrix/clock.js'
import { activation, delivered, dispatch, enter, programHarness, programSends, seedProgramWithTemplates, startClock, subject, type ProgramHarness } from '../programs/helpers.js'

const NOW = new Date('2026-03-10T12:00:00Z')
const at = (ms: number) => new Date(NOW.getTime() + ms)
const never = () => null
type Marketing = NonNullable<ContactPolicy['marketing']>

const decide = (over: Partial<ContactPolicyInput>, marketing: Marketing = {}) =>
  decideContactPolicy({
    policy: { marketing: { quietAfterActivity: { hours: 2, lastActiveAt: never }, ...marketing } },
    now: NOW,
    kind: 'marketing',
    origin: 'program',
    queuedAt: NOW,
    timezone: 'UTC',
    history: [],
    pending: [],
    ...over,
  })

describe('decideContactPolicy — quietAfterActivity', () => {
  it('never active, or quiet for long enough → send', () => {
    expect(decide({ lastActiveAt: null })).toEqual({ action: 'send' })
    expect(decide({ lastActiveAt: at(-2 * HOUR) })).toEqual({ action: 'send' })
  })
  it('active recently → wait until `hours` after it, and remember since when', () => {
    expect(decide({ lastActiveAt: at(-30 * MINUTE) })).toEqual({
      action: 'defer',
      notBefore: at(90 * MINUTE),
      reason: 'recent_activity',
      activityHeldSince: NOW,
    })
  })
  it('transactional mail never waits', () => {
    expect(decide({ kind: 'transactional', lastActiveAt: NOW })).toEqual({ action: 'send' })
  })
  it('still active on the next look → waits again, counting from the first hold', () => {
    const d = decide({ lastActiveAt: at(-MINUTE), activityHeldSince: at(-5 * HOUR) })
    expect(d).toMatchObject({ action: 'defer', activityHeldSince: at(-5 * HOUR) })
  })
  it('holds one send for at most maxHoldHours, 24 unless set', () => {
    expect(decide({ lastActiveAt: NOW, activityHeldSince: at(-23 * HOUR) })).toMatchObject({ notBefore: at(HOUR) })
    expect(decide({ lastActiveAt: NOW, activityHeldSince: at(-24 * HOUR) })).toEqual({ action: 'send' })
    const short = { quietAfterActivity: { hours: 2, maxHoldHours: 6, lastActiveAt: never } }
    expect(decide({ lastActiveAt: NOW, activityHeldSince: at(-6 * HOUR) }, short)).toEqual({ action: 'send' })
  })
  it('a time in the future counts as now', () => {
    expect(decide({ lastActiveAt: at(10 * HOUR) })).toMatchObject({ notBefore: at(2 * HOUR) })
  })
  it('joins the other rules: the latest wins, night hours last, and the hold is still counted', () => {
    expect(decide({ lastActiveAt: NOW, history: [at(-HOUR)] }, { minGapHours: 20 })).toMatchObject({ reason: 'min_gap', notBefore: at(19 * HOUR), activityHeldSince: NOW })
    const evening = new Date('2026-03-10T20:00:00Z')
    expect(decide({ now: evening, queuedAt: evening, lastActiveAt: evening }, { quietHours: { start: '21:00', end: '08:00' } })).toEqual({
      action: 'defer',
      notBefore: new Date('2026-03-11T08:00:00Z'),
      reason: 'quiet_hours',
      activityHeldSince: evening,
    })
  })
})

describe('config', () => {
  it('rejects what cannot work', () => {
    const bad = (q: object) => () => assertValidContactPolicy({ marketing: { quietAfterActivity: q as never } })
    expect(bad({ hours: 0, lastActiveAt: never })).toThrow(/hours must be > 0/)
    expect(bad({ hours: 2, maxHoldHours: -1, lastActiveAt: never })).toThrow(/maxHoldHours must be > 0/)
    expect(bad({ hours: 2 })).toThrow(/lastActiveAt must be a function/)
    expect(bad({ hours: 2, lastActiveAt: never })).not.toThrow()
  })
})

describe('at dispatch', () => {
  let P: ProgramHarness
  const lastActive = new Map<string, Date>()
  let broken = false
  const slug = 'activation'

  beforeAll(async () => {
    P = await programHarness({
      contactPolicy: {
        marketing: {
          quietAfterActivity: {
            hours: 2,
            lastActiveAt: async (c) => {
              if (broken) throw new Error('db down')
              return lastActive.get(c.externalId) ?? null
            },
          },
        },
      },
    })
    await seedProgramWithTemplates(P.H, activation())
    await P.H.seedTemplate({ slug: 'news', kind: 'marketing', subject: 'News' })
    await P.H.seedTemplate({ slug: 'receipt', kind: 'transactional', subject: 'Receipt' })
  }, 120_000)
  afterAll(async () => {
    restoreClock()
    if (P) await P.H.stop()
  })
  afterEach(() => {
    broken = false
    restoreClock()
  })

  const row = async (_id: ObjectId) => (await P.H.mailer.collections.sends.findOne({ _id }))!
  async function queue(externalId: string, templateSlug = 'news') {
    const key = `${externalId}-${Math.random()}`
    await P.H.mailer.sendOneOff({ templateSlug, externalId, dedupeKey: key })
    return (await P.H.mailer.collections.sends.findOne({ dedupeKey: `oneoff:${key}` }))!._id as ObjectId
  }

  it('holds a one-off until the person has been quiet, asking again each time', async () => {
    const t = startClock()
    const { owners } = await subject(P)
    const who = owners[0]!.externalId
    lastActive.set(who, t)
    const id = await queue(who)
    await dispatchSend(id, P.H.ctx)
    expect(await row(id)).toMatchObject({ status: 'deferred', notBefore: new Date(t.getTime() + 2 * HOUR), policyDeferral: { reason: 'recent_activity', activityHeldSince: t } })

    advance(HOUR)
    lastActive.set(who, new Date())
    advance(HOUR)
    await releaseDueDeferredSends(P.H.ctx)
    await dispatchSend(id, P.H.ctx)
    expect(await row(id)).toMatchObject({ status: 'deferred', notBefore: new Date(t.getTime() + 3 * HOUR), policyDeferral: { count: 2, activityHeldSince: t } })

    advance(HOUR)
    await releaseDueDeferredSends(P.H.ctx)
    await dispatchSend(id, P.H.ctx)
    expect((await row(id)).status).toBe('sent')
  })

  it('lets it go after 24 hours of activity that never stops', async () => {
    const t = startClock()
    const { owners } = await subject(P)
    const who = owners[0]!.externalId
    const id = await queue(who)
    let hours = 0
    for (; hours <= 30; hours++) {
      lastActive.set(who, new Date())
      await releaseDueDeferredSends(P.H.ctx)
      await dispatchSend(id, P.H.ctx)
      if ((await row(id)).status === 'sent') break
      advance(HOUR)
    }
    expect(hours).toBe(24)
    expect((await row(id)).sentAt!.getTime()).toBe(t.getTime() + 24 * HOUR)
  })

  it('sends transactional mail at once, and nothing at all when the question cannot be answered', async () => {
    startClock()
    const { owners } = await subject(P)
    const who = owners[0]!.externalId
    lastActive.set(who, new Date())
    const receipt = await queue(who, 'receipt')
    await dispatchSend(receipt, P.H.ctx)
    expect((await row(receipt)).status).toBe('sent')

    broken = true
    const news = await queue(who)
    await expect(dispatchSend(news, P.H.ctx)).rejects.toThrow('db down')
    expect((await row(news)).sentAt).toBeNull()
  })

  it('someone who does several things in one sitting gets one email, about what is left', async () => {
    startClock()
    const { subjectId, owners } = await subject(P)
    const who = owners[0]!.externalId
    lastActive.set(who, new Date())
    await enter(P, slug, subjectId)
    await tickProgram(P.H.ctx, slug, subjectId)
    await dispatch(P)
    for (const change of [{ shopify_connected: true }, { ga4_connected: true }]) {
      advance(20 * MINUTE)
      P.facts.set(subjectId, change)
      lastActive.set(who, new Date())
      await P.H.mailer.fire('Facts Changed', subjectId)
      await tickProgram(P.H.ctx, slug, subjectId)
      await dispatch(P)
    }
    expect(delivered(P, owners)).toHaveLength(0)
    for (let i = 0; i < 8; i++) {
      advance(HOUR)
      await releaseDueDeferredSends(P.H.ctx)
      await dispatch(P)
      await tickProgram(P.H.ctx, slug, subjectId)
      await dispatch(P)
    }
    expect(delivered(P, owners).map((m) => m.subject)).toEqual([expect.stringContaining('Install the agent 1/2')])
    expect((await programSends(P, subjectId)).map((s) => s.exitReason ?? s.status)).toEqual(['satisfied_before_send', 'sent'])
  })
})
