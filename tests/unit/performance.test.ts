import { describe, expect, it, vi } from 'vitest'
import { PerformanceRecorder } from '../../src/core/performance'

describe('performance diagnostics', () => {
  it('preserves early examples when a second action enters a burst', () => {
    const p = new PerformanceRecorder()
    for (let i = 0; i < 5; i++) p.observe('first', 300)
    for (let i = 0; i < 40; i++) p.observe('second', 900 - i)
    const examples = p.snapshot().details.filter((item) => item.action === 'second')
    expect(examples.some((item) => item.durationMs === 899)).toBe(true)
  })
  it('keeps counts, caps detail and recovers after a storm', () => {
    const p = new PerformanceRecorder()
    p.observe('warm', 2)
    for (let i = 0; i < 5000; i++) p.observe('home', i, 'failed')
    const r = p.snapshot()
    expect(r.mode).toBe('limited')
    expect(r.groups[0]?.first.durationMs).toBe(0)
    expect(r.groups[0]?.worst.durationMs).toBe(4999)
    expect(r.groups[0]?.total).toBe(5000)
    expect(r.recent.length).toBe(8)
    expect(r.recent[7]?.durationMs).toBe(4999)
    expect(r.details.length).toBeLessThanOrEqual(128)
    expect(r.merged).toBeGreaterThan(4000)
    expect(r.total).toBe(5001)
    for (let i = 0; i < 8; i++) p.observe('warm', 5)
    expect(p.snapshot().mode).toBe('recovering')
    for (let i = 0; i < 8; i++) p.observe('warm', 1)
    expect(p.snapshot().mode).toBe('normal')
  })

  it('links a parent, counts once and bounds cardinality', () => {
    let ms = 1
    const p = new PerformanceRecorder(() => ms)
    const a = p.begin('api', 'e'.repeat(32))
    ms = 300
    a.finish('cancelled')
    a.finish()
    expect(p.snapshot().total).toBe(1)
    expect(p.snapshot().details[0]?.id).toBe('e'.repeat(32))
    for (let i = 0; i < 512; i++) p.observe('item' + String(i), 1)
    expect(Object.keys(p.snapshot().counters).length).toBeLessThanOrEqual(64)
    p.observe('/private?token=never', 5)
    expect(JSON.stringify(p.snapshot())).not.toContain('never')
  })

  it('isolates an offline exporter and retries after backoff', async () => {
    let ms = 0
    const p = new PerformanceRecorder(() => ms)
    let calls = 0
    p.connect(() => (++calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve()))
    p.observe('click', 2)
    expect(await p.flush()).toBe(false)
    expect(await p.flush()).toBe(false)
    expect(p.snapshot().failures).toBe(1)
    ms = 501
    expect(await p.flush()).toBe(true)
    expect(p.snapshot().pending).toBe(0)
    p.setPressure(true)
    for (let i = 0; i < 30; i++) p.observe('click', 2)
    expect(p.snapshot().mode).toBe('limited')
    p.setPressure(false)
    for (let i = 0; i < 16; i++) p.observe('click', 2)
    expect(p.snapshot().mode).toBe('normal')
  })
})

describe('export deadlines', () => {
  it('recovers when the exporter hangs and ignores its late completion', async () => {
    vi.useFakeTimers()
    try {
      const p = new PerformanceRecorder()
      let finish = () => {}
      let calls = 0
      p.connect(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve
          })
      )
      p.observe('query', 1)
      const attempt = p.flush()
      await vi.advanceTimersByTimeAsync(2100)
      expect(p.snapshot().failures).toBe(1)
      expect(await attempt).toBe(false)
      p.connect(async (batch) => {
        calls += batch.length
      })
      await vi.advanceTimersByTimeAsync(501)
      await p.flush()
      finish()
      await Promise.resolve()
      expect(calls).toBe(1)
      expect(p.snapshot().pending).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
  it('switches exporters without waiting for a stalled callback', async () => {
    const p = new PerformanceRecorder()
    p.connect(() => new Promise<void>(() => {}))
    p.observe('login', 1)
    const first = p.flush()
    const sent: string[] = []
    p.connect(async (batch) => {
      sent.push(...batch.map((x) => x.span))
    })
    await p.flush()
    expect(sent.length).toBe(1)
    expect(await first).toBe(false)
    expect(p.snapshot().pending).toBe(0)
  })
})

it('drains small batches, backlog and paused exports without a new request', async () => {
  vi.useFakeTimers()
  const p = new PerformanceRecorder()
  try {
    let delivered = 0
    p.connect(async (batch) => {
      delivered += batch.length
    })
    p.observe('one', 1)
    await vi.advanceTimersByTimeAsync(1001)
    expect(delivered).toBe(1)
    for (let i = 0; i < 640; i++) p.observe('next', 1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(delivered).toBe(41)
    expect(p.snapshot().pending).toBe(0)
    for (let i = 0; i < 16; i++) p.observe('paused', 1)
    p.setPressure(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(delivered).toBe(41)
    p.setPressure(false)
    for (let i = 0; i < 8; i++) p.observe('light', 1)
    await vi.advanceTimersByTimeAsync(1001)
    expect(delivered).toBe(42)
  } finally {
    p.connect()
    vi.useRealTimers()
  }
})

it('keeps attempts separate without storing arbitrary labels', () => {
  const r = new PerformanceRecorder()
  const parent = r.begin('search')
  const a = r.begin('http.request', parent.id, parent.span, 1)
  const b = r.begin('http.request', parent.id, parent.span, 2)
  a.finish('failed')
  b.finish()
  parent.finish()
  const [first, second] = r.snapshot().recent
  expect(first?.parentSpan).toBe(parent.span)
  expect(first?.sampleReason).toBe('incident')
  expect(second?.attempt).toBe(2)
  expect(second?.id).toBe(parent.id)
  expect(second?.span).not.toBe(first?.span)
  const invalid = r.begin('request', parent.id, 'not-a-span', -3)
  invalid.finish()
  const final = r.snapshot().recent.slice(-1)[0]
  expect(final?.parentSpan).toBeNull()
  expect(final?.attempt).toBe(1)
})

it('does not credit quiet events while pressure is still asserted', () => {
  const rec = new PerformanceRecorder()
  rec.setPressure(true)
  for (let i = 0; i < 64; i++) rec.observe('ok', 1)
  rec.setPressure(false)
  for (let i = 1; i <= 16; i++) {
    rec.observe('ok', 1)
    expect(rec.snapshot().mode).toBe(i < 8 ? 'limited' : i < 16 ? 'recovering' : 'normal')
  }
})
