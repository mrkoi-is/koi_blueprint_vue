import { it, expect, vi } from 'vitest'
import { LocalHistory } from '../../src/core/local-history'
import { PerformanceRecorder } from '../../src/core/performance'

it('后台提交有界快照，磁盘错误后能继续，保留上次成功结果', async () => {
  const rec = new PerformanceRecorder()
  let body: string | undefined
  let full = false
  const port = {
    read: async () => body,
    save: async (v: string) => {
      if (full) throw new Error('full')
      body = v
    }
  }
  const history = new LocalHistory(rec, port)
  try {
    rec.observe('home', 32, 'failed')
    expect(await history.flush()).toBe(true)
    expect((await history.previous())?.total).toBe(1)
    full = true
    rec.observe('home', 34, 'failed')
    expect(await history.flush()).toBe(false)
    expect((await history.previous())?.total).toBe(1)
    expect(history.failures).toBe(1)
    full = false
    expect(await history.flush()).toBe(true)
    const next = new LocalHistory(new PerformanceRecorder(), port)
    try {
      expect((await next.previous())?.total).toBe(2)
      body = '{}'
      await expect(next.previous()).rejects.toThrow()
    } finally {
      next.stop()
    }
  } finally {
    history.stop()
  }
})
it('连续触发只有一个写任务，销毁撤销定时器', async () => {
  vi.useFakeTimers()
  const rec = new PerformanceRecorder()
  const save = vi.fn(async (_text: string) => {})
  const history = new LocalHistory(rec, { read: async () => undefined, save })
  try {
    for (let i = 0; i < 100; i++) rec.observe('list', 1)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2001)
    expect(save).toHaveBeenCalledTimes(1)
    rec.observe('bad', 5, 'failed')
    history.stop()
    await vi.advanceTimersByTimeAsync(2001)
    expect(save).toHaveBeenCalledTimes(1)
  } finally {
    history.stop()
    vi.useRealTimers()
  }
})
