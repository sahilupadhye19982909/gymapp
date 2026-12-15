// Keeps the pose tracker on this origin.
//
// MediaPipe's JavaScript carries a usage logger that POSTs to https://odml.pa.googleapis.com/v1/log
// (every 60 seconds and when a tracker is closed). openGym has no telemetry, so the worker that
// holds the library installs this first: every network call is refused unless it goes to the
// worker's own origin, which is where the model and WebAssembly come from (lib/pose/assets.ts).
// The refusal reaches the library as an ordinary failed request and it carries on. A test starts
// the real library in a browser and checks that nothing else leaves (docs/FORM_CHECK.md).

/** Whether `url` (absolute or relative to `origin`) points at `origin`; blob: and data: stay local. */
export function sameOrigin(url: string, origin: string): boolean {
  try {
    const u = new URL(url, origin)
    if (u.protocol === 'blob:' || u.protocol === 'data:') return true
    return u.origin === new URL(origin).origin
  } catch { return false }
}

interface Scope {
  location: { origin: string }
  fetch?: (input: unknown, init?: unknown) => Promise<unknown>
  XMLHttpRequest?: { prototype: { open: (...a: unknown[]) => unknown } }
  navigator?: { sendBeacon?: (...a: unknown[]) => boolean }
  WebSocket?: unknown
}

/** Replaces fetch, XMLHttpRequest.open, sendBeacon and WebSocket on `scope`. Returns how many
 *  requests were refused so far, for tests and the spike page. */
export function installOfflineGuard(scope: Scope, onBlock?: (url: string) => void): () => number {
  let blocked = 0
  const origin = scope.location.origin
  const refuse = (url: string) => { blocked++; onBlock?.(url) }
  const urlOf = (input: unknown): string =>
    typeof input === 'string' ? input : (input as { url?: string; href?: string })?.url || (input as { href?: string })?.href || String(input)

  const realFetch = scope.fetch?.bind(scope)
  if (realFetch) {
    scope.fetch = (input, init) => {
      const url = urlOf(input)
      if (sameOrigin(url, origin)) return realFetch(input, init)
      refuse(url)
      return Promise.reject(new TypeError('blocked: off-origin request'))
    }
  }
  const xhr = scope.XMLHttpRequest?.prototype
  if (xhr) {
    const open = xhr.open
    xhr.open = function (this: unknown, method: unknown, url: unknown, ...rest: unknown[]) {
      if (!sameOrigin(String(url), origin)) { refuse(String(url)); throw new DOMException('blocked: off-origin request', 'NetworkError') }
      return open.call(this, method, url, ...rest)
    }
  }
  if (scope.navigator && 'sendBeacon' in scope.navigator) {
    scope.navigator.sendBeacon = (url: unknown) => { refuse(String(url)); return false }
  }
  if ('WebSocket' in scope) {
    scope.WebSocket = function (url: unknown) { refuse(String(url)); throw new DOMException('blocked: off-origin request', 'SecurityError') }
  }
  return () => blocked
}
