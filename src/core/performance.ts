export type Outcome = 'ok' | 'failed' | 'cancelled' | 'rejected'
export type Mode = 'normal' | 'burst' | 'limited' | 'recovering'
export interface TraceEvent {
  readonly schema: 1
  readonly id: string
  readonly span: string
  readonly action: string
  readonly atMs: number
  readonly durationMs: number
  readonly parentSpan: string | null
  readonly attempt: number
  readonly sampleReason: 'incident' | 'context' | 'periodic' | 'recent'
  readonly outcome: Outcome
}
interface Stats {
  total: number
  failed: number
  cancelled: number
  rejected: number
  slow: number
  sumMs: number
  maxMs: number
}
export type Sender = (batch: readonly TraceEvent[]) => Promise<void>
const tracePattern = /^[0-9a-f]{32}$/u
function makeId(): string {
  return Array.from({ length: 4 }, () =>
    Math.floor(Math.random() * 0x100000000)
      .toString(16)
      .padStart(8, '0')
  ).join('')
}
function idleStats(): Stats {
  return { total: 0, failed: 0, cancelled: 0, rejected: 0, slow: 0, sumMs: 0, maxMs: 0 }
}
function label(key: string, counts: Map<string, Stats>): string {
  return /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/u.test(key) && (counts.size < 63 || counts.has(key))
    ? key
    : 'other'
}

// Only stable operation names are accepted. Never record URLs or request bodies.
export class PerformanceRecorder {
  private readonly counts = new Map<string, Stats>()
  private readonly recent: TraceEvent[] = []
  private readonly details: TraceEvent[] = []
  private readonly groups = new Map<
    string,
    { first: TraceEvent; worst: TraceEvent; total: number }
  >()
  private sequence = 0
  private follow = 0
  private streak = 0
  private quiet = 0
  private pressure = false
  private mode: Mode = 'normal'
  private dropped = 0
  private merged = 0
  private skipped = 0
  private failures = 0
  private pending: TraceEvent[] = []
  private sender: Sender | undefined
  private nextAttempt = 0
  private backoff = 500

  constructor(
    private readonly now: () => number = Date.now,
    private readonly slowMs = 200
  ) {}

  begin(action: string, parent?: string, parentSpan?: string, attempt = 1) {
    const id = parent && tracePattern.test(parent) ? parent : makeId()
    const span = makeId().slice(0, 16)
    const start = this.now()
    let ended = false
    return {
      id,
      span,
      finish: (outcome: Outcome = 'ok') => {
        if (ended) return
        ended = true
        this.observe(
          action,
          Math.max(0, this.now() - start),
          outcome,
          id,
          span,
          parent && tracePattern.test(parent) ? parentSpan : undefined,
          attempt
        )
      }
    }
  }

  observe(
    action: string,
    durationMs: number,
    outcome: Outcome = 'ok',
    id = makeId(),
    span = makeId().slice(0, 16),
    parentSpan?: string,
    attempt = 1
  ) {
    if (!Number.isFinite(durationMs) || durationMs < 0) {
      this.dropped++
      return
    }
    const key = label(action, this.counts)
    const stats = this.counts.get(key) ?? idleStats()
    const slow = durationMs > this.slowMs
    stats.total++
    if (outcome !== 'ok') stats[outcome]++
    if (slow) stats.slow++
    stats.sumMs += durationMs
    stats.maxMs = Math.max(durationMs, stats.maxMs)
    this.counts.set(key, stats)
    const event: TraceEvent = Object.freeze({
      schema: 1,
      id,
      span,
      action: key,
      ...this.context(slow, outcome, parentSpan, attempt),
      durationMs,
      atMs: this.now(),
      outcome
    })
    this.sequence++
    const incident = this.unhealthy(slow, outcome)
    const wasLimited = this.mode === 'limited'
    this.transition(incident)
    if (incident) this.incident(event)
    else if (this.shouldKeepDetail()) {
      this.follow = Math.max(0, this.follow - 1)
      this.keep(event)
    } else this.skipped++
    if (wasLimited) this.schedule()
    this.recent.push(event)
    if (this.recent.length > 8) this.recent.shift()
  }

  private shouldKeepDetail() {
    return this.mode !== 'limited' && (this.follow > 0 || this.sequence % 16 === 1)
  }

  setPressure(active: boolean) {
    this.pressure = active
    if (active) {
      this.mode = 'limited'
      this.quiet = 0
    }
  }

  private unhealthy(slow: boolean, outcome: Outcome) {
    return slow || outcome === 'failed' || outcome === 'rejected'
  }

  private transition(bad: boolean) {
    this.streak = bad ? this.streak + 1 : 0
    this.quiet = this.pressure || bad ? 0 : this.quiet + 1
    if (this.pressure || this.streak >= 32) this.mode = 'limited'
    else if (this.quiet >= 16) this.mode = 'normal'
    else if (this.quiet >= 8 && this.mode !== 'normal') this.mode = 'recovering'
    else if (this.streak >= 4 && this.mode !== 'limited') this.mode = 'burst'
  }

  private incident(event: TraceEvent) {
    const key = event.action + '.' + event.outcome
    const old = this.groups.get(key)
    if (!old) {
      if (this.groups.size >= 64) {
        const first = this.groups.keys().next().value
        if (first !== undefined) this.groups.delete(first)
        this.dropped++
      }
      this.groups.set(key, { first: event, worst: event, total: 1 })
    } else {
      old.total++
      if (event.durationMs > old.worst.durationMs) old.worst = event
      if (this.mode !== 'normal' && old.total > 3 && old.total % 32 !== 0) {
        this.merged++
        return
      }
    }
    if (this.mode !== 'limited') {
      for (const row of this.recent) this.keep(row)
      this.follow = 4
    }
    this.keep(event)
  }

  private context(
    slow: boolean,
    outcome: Outcome,
    parentSpan: string | undefined,
    attempt: number
  ): Pick<TraceEvent, 'sampleReason' | 'parentSpan' | 'attempt'> {
    return {
      parentSpan: parentSpan && /^[a-f0-9]{16}$/u.test(parentSpan) ? parentSpan : null,
      attempt: Number.isInteger(attempt) && attempt > 0 && attempt <= 999 ? attempt : 1,
      sampleReason: this.unhealthy(slow, outcome)
        ? 'incident'
        : this.follow > 0
          ? 'context'
          : this.sequence % 16 === 0
            ? 'periodic'
            : 'recent'
    }
  }

  private sampleListener: (() => void) | undefined

  onSample(listener: (() => void) | undefined) {
    this.sampleListener = listener
  }

  private keep(event: TraceEvent) {
    if (this.details.includes(event)) return
    if (this.details.length >= 128) {
      this.details.shift()
      this.dropped++
    }
    this.details.push(event)
    try {
      this.sampleListener?.()
    } catch {
      this.failures++
    }
    if (!this.sender || this.mode === 'limited') return
    if (this.pending.length >= 64) {
      this.pending.shift()
      this.dropped++
    }
    this.pending.push(event)
    this.schedule()
    if (this.pending.length >= 8 || event.outcome === 'failed') void this.flush()
  }

  private flight: { batch: TraceEvent[]; cancel: () => void } | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined

  private schedule(delay = 1000) {
    if (
      this.retryTimer !== undefined ||
      this.flight ||
      !this.sender ||
      this.mode === 'limited' ||
      !this.pending.length
    )
      return
    this.retryTimer = setTimeout(
      () => {
        this.retryTimer = undefined
        void this.flush()
      },
      Math.max(delay, this.nextAttempt - this.now())
    )
  }

  private restore(batch: TraceEvent[]) {
    const retry = batch.concat(this.pending)
    this.dropped += Math.max(0, retry.length - 64)
    this.pending = retry.slice(0, 64)
  }

  connect(sender?: Sender) {
    if (this.sender === sender) return
    if (this.retryTimer !== undefined) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    const previous = this.flight
    this.flight = undefined
    this.sender = sender
    this.backoff = 500
    this.nextAttempt = 0
    if (previous) {
      previous.cancel()
      this.restore(previous.batch)
    }
    if (!sender) {
      this.dropped += this.pending.length
      this.pending = []
    } else if (this.pending.length) {
      void this.flush()
    }
  }

  private retry(batch: TraceEvent[]) {
    this.failures++
    this.restore(batch)
    const delay = this.backoff
    this.nextAttempt = this.now() + delay
    this.backoff = Math.min(30000, delay * 2)
  }

  async flush(): Promise<boolean> {
    const send = this.sender
    if (!send || this.flight || !this.pending.length || this.mode === 'limited') return false
    if (this.retryTimer !== undefined) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    if (this.now() < this.nextAttempt) {
      this.schedule(5)
      return false
    }
    const batch = this.pending.splice(0, 16)
    let stop: () => void = () => undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<false>((resolve) => {
      stop = () => resolve(false)
      timer = setTimeout(stop, 2000)
    })
    const attempt = { batch, cancel: stop }
    this.flight = attempt
    try {
      const delivered = await Promise.race([send(batch.slice()).then(() => true), deadline])
      if (this.flight !== attempt) return false
      if (!delivered) {
        this.retry(batch)
        return false
      }
      this.backoff = 500
      return true
    } catch {
      if (this.flight === attempt) this.retry(batch)
      return false
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      if (this.flight === attempt) {
        this.flight = undefined
        this.schedule(5)
      }
    }
  }

  snapshot() {
    return {
      schema: 1,
      mode: this.mode,
      total: this.sequence,
      merged: this.merged,
      skipped: this.skipped,
      dropped: this.dropped,
      failures: this.failures,
      pending: this.pending.length,
      counters: Object.fromEntries(Array.from(this.counts, ([k, v]) => [k, { ...v }])),
      groups: Array.from(this.groups.values(), (v) => ({ ...v })),
      recent: this.recent.slice(),
      details: this.details.slice()
    }
  }
}
