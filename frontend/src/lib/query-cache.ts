import { useEffect, useRef, useState } from "react"

// In-memory cache for GET results. Pages render cached data instantly and
// revalidate in the background, so revisiting a page never shows a loading state.

const CACHE_VERSION = "v2"
const storedVersion = typeof localStorage !== "undefined" ? localStorage.getItem("cacheVersion") : null
if (storedVersion !== CACHE_VERSION) {
  if (typeof localStorage !== "undefined") localStorage.setItem("cacheVersion", CACHE_VERSION)
  // Clear stale cache on version mismatch
}
const cache = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()
const dataListeners = new Map<string, Set<() => void>>()
const revalidateListeners = new Set<() => void>()

export function readCache<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined
}

export function loadCached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const pending = inflight.get(key)
  if (pending) return pending as Promise<T>

  const request = fetcher()
    .then(data => {
      cache.set(key, data)
      inflight.delete(key)
      dataListeners.get(key)?.forEach(fn => fn())
      return data
    })
    .catch(err => {
      inflight.delete(key)
      throw err
    })

  inflight.set(key, request)
  return request
}

// Called after any write succeeds: every mounted page refetches in the background.
export function invalidateAll() {
  revalidateListeners.forEach(fn => fn())
}

export function clearCache() {
  cache.clear()
  inflight.clear()
}

export function useCachedQuery<T>(key: string | null, fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(() => (key ? readCache<T>(key) : undefined))
  const [error, setError] = useState<Error | null>(null)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const runRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (!key) return
    let alive = true
    setData(readCache<T>(key))
    setError(null)

    const run = () =>
      loadCached(key, () => fetcherRef.current())
        .then(result => {
          if (alive) {
            setData(result)
            setError(null)
          }
        })
        .catch(err => {
          if (alive) setError(err instanceof Error ? err : new Error("Request failed"))
        })
    runRef.current = run

    const onData = () => {
      if (alive) setData(readCache<T>(key))
    }
    const listeners = dataListeners.get(key) ?? new Set<() => void>()
    listeners.add(onData)
    dataListeners.set(key, listeners)
    revalidateListeners.add(run)

    run()

    return () => {
      alive = false
      listeners.delete(onData)
      revalidateListeners.delete(run)
    }
  }, [key])

  return {
    data,
    error,
    loading: data === undefined && error === null,
    refresh: () => runRef.current(),
  }
}
