import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openEventStream } from './event-stream'

/** A stand-in EventSource the test drives: open it, send events, fail it. */
class FakeSource extends EventTarget {
  readyState = 0
  closed = false
  close() {
    this.closed = true
    this.readyState = 2
  }
  connect() {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }
  send(name: string, data: string) {
    this.dispatchEvent(Object.assign(new Event(name), { data }))
  }
  /** `gaveUp`: what the browser does after an error response (it won't retry). */
  fail(gaveUp: boolean) {
    this.readyState = gaveUp ? 2 : 0
    this.dispatchEvent(new Event('error'))
  }
}

describe('openEventStream', () => {
  let sources: FakeSource[]
  let page: EventTarget & { visibilityState: string }
  const open = (onStatus = vi.fn()) => {
    const events: string[] = []
    const close = openEventStream('/events', {
      on: { sync: (data) => events.push(data) },
      onStatus,
      create: () => {
        const s = new FakeSource()
        sources.push(s)
        return s
      },
    })
    return { events, close, onStatus }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    sources = []
    page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    vi.stubGlobal('document', page)
    vi.stubGlobal('window', new EventTarget())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('passes events on by name', () => {
    const { events, onStatus } = open()
    sources[0].connect()
    sources[0].send('sync', 'a')
    sources[0].send('ping', '')
    expect(events).toEqual(['a'])
    expect(onStatus).toHaveBeenLastCalledWith(true)
  })

  it('leaves retrying to the browser while it is retrying', () => {
    const { onStatus } = open()
    sources[0].fail(false)
    vi.advanceTimersByTime(60_000)
    expect(sources).toHaveLength(1)
    expect(onStatus).toHaveBeenLastCalledWith(false)
  })

  it('reopens when the browser gives up, waiting longer after each failure', () => {
    const { events } = open()
    sources[0].fail(true)
    vi.advanceTimersByTime(999)
    expect(sources).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sources).toHaveLength(2)

    sources[1].fail(true)
    vi.advanceTimersByTime(1999)
    expect(sources).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(sources).toHaveLength(3)

    // Connected again: events flow, and the next failure waits 1 s again.
    sources[2].connect()
    sources[2].send('sync', 'back')
    expect(events).toEqual(['back'])
    sources[2].fail(true)
    vi.advanceTimersByTime(1000)
    expect(sources).toHaveLength(4)
  })

  it('waits at most maxDelay', () => {
    open()
    for (let i = 0; i < 10; i++) {
      sources.at(-1)!.fail(true)
      vi.advanceTimersByTime(30_000)
    }
    expect(sources).toHaveLength(11)
  })

  it('retries at once when the page is shown again', () => {
    open()
    sources[0].fail(true)
    page.dispatchEvent(new Event('visibilitychange'))
    expect(sources).toHaveLength(2)
    // The pending retry was replaced, not added to.
    vi.advanceTimersByTime(60_000)
    expect(sources).toHaveLength(2)
  })

  it('stops for good when closed', () => {
    const { close } = open()
    sources[0].fail(true)
    close()
    vi.advanceTimersByTime(60_000)
    page.dispatchEvent(new Event('visibilitychange'))
    expect(sources).toHaveLength(1)
    expect(sources[0].closed).toBe(true)
  })
})
