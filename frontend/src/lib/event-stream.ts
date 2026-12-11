/** What this needs of an EventSource. */
interface Source {
  readonly readyState: number
  addEventListener(type: string, listener: (event: Event) => void): void
  close(): void
}

export interface EventStreamOptions {
  /** Called with each event's data, by event name. */
  on: Record<string, (data: string) => void>
  /** Whether the stream is connected now; false while it's being reopened. */
  onStatus?: (connected: boolean) => void
  /** The longest wait between attempts, in ms. */
  maxDelay?: number
  /** For tests. */
  create?: (url: string) => Source
}

const CLOSED = 2 // EventSource.CLOSED

/**
 * An EventSource that doesn't give up. The browser retries a dropped stream by
 * itself, but stops for good when the server answers with an error even once
 * (a proxy's 502 while the backend restarts, a deploy, a blip on stage wifi).
 * Then this opens a new one, waiting longer after each failure in a row;
 * coming back to the page (a phone woken up) or the network coming back
 * retries at once. Returns a function that closes it.
 */
export function openEventStream(url: string, { on, onStatus, maxDelay = 30_000, create = (u) => new EventSource(u, { withCredentials: true }) }: EventStreamOptions): () => void {
  let source: Source | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let stopped = false

  const open = () => {
    clearTimeout(timer)
    timer = undefined
    source?.close()
    const current = create(url)
    source = current
    current.addEventListener('open', () => {
      failures = 0
      onStatus?.(true)
    })
    for (const [name, handle] of Object.entries(on)) {
      current.addEventListener(name, (event) => handle((event as MessageEvent<string>).data))
    }
    current.addEventListener('error', () => {
      if (stopped || current !== source) return
      onStatus?.(false)
      // Still CONNECTING: the browser is retrying by itself.
      if (current.readyState !== CLOSED) return
      timer = setTimeout(open, Math.min(1000 * 2 ** failures++, maxDelay))
    })
  }

  // Back on the page or the network: don't wait out the delay.
  const retryNow = () => {
    if (stopped || document.visibilityState !== 'visible' || source?.readyState !== CLOSED) return
    failures = 0
    open()
  }

  open()
  document.addEventListener('visibilitychange', retryNow)
  window.addEventListener('online', retryNow)
  return () => {
    stopped = true
    clearTimeout(timer)
    source?.close()
    document.removeEventListener('visibilitychange', retryNow)
    window.removeEventListener('online', retryNow)
  }
}
