import type { PerformanceRecorder } from './performance'

export interface SnapshotPort {
  read(): Promise<string | undefined>
  save(value: string): Promise<void>
}

type Snapshot = ReturnType<PerformanceRecorder['snapshot']>
function encode(s: Snapshot) {
  const body = JSON.stringify(s)
  // 诊断字段只包含固定的英文标识和数字，不写入业务文案。
  if (body.length > 131072 || /[^ -~]/.test(body))
    throw new Error('snapshot exceeds storage budget')
  return body
}

export class LocalHistory {
  private timer: ReturnType<typeof setTimeout> | undefined
  private active: Promise<boolean> | undefined
  private dirty = false
  private closed = false
  private delay = 2000
  private revision = 0
  private committed = 0
  failures = 0
  constructor(
    private readonly recorder: PerformanceRecorder,
    private readonly port: SnapshotPort
  ) {
    recorder.onSample(() => this.notify())
  }
  private notify() {
    this.revision++
    this.dirty = true
    this.schedule()
  }
  private schedule() {
    if (!this.closed && this.dirty && !this.active && this.timer === undefined) {
      this.timer = setTimeout(() => {
        this.timer = undefined
        void this.flush()
      }, this.delay)
    }
  }
  async previous(): Promise<Snapshot | undefined> {
    const body = await this.port.read()
    if (body === undefined) return
    if (body.length > 131072) throw new Error('invalid history size')
    const value: unknown = JSON.parse(body)
    if (
      !value ||
      typeof value !== 'object' ||
      !('schema' in value) ||
      value.schema !== 1 ||
      !('details' in value) ||
      !Array.isArray(value.details) ||
      value.details.length > 128 ||
      !('total' in value) ||
      !Number.isSafeInteger(value.total)
    )
      throw new Error('invalid history')
    return value as Snapshot
  }
  private async persist(revision: number) {
    try {
      const data = this.recorder.snapshot()
      if (data.mode === 'limited') return false
      await this.port.save(encode(data))
      this.committed = revision
      this.delay = 2000
      return true
    } catch {
      this.failures++
      this.delay = Math.min(this.delay * 2, 30000)
      return false
    }
  }
  flush(): Promise<boolean> {
    if (this.active) return this.active
    if (!this.dirty || this.closed) return Promise.resolve(false)
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.active = this.persist(this.revision).finally(() => {
      this.active = undefined
      this.dirty = this.revision !== this.committed
      this.schedule()
    })
    return this.active
  }
  stop() {
    this.closed = true
    this.recorder.onSample(undefined)
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
  }
}
