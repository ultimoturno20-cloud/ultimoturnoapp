/** Only the active claim needs periodic updates. Full sector reads still run
 * on navigation, focus, mutations and an explicit refresh. */
export function isLiveClaimView(view: string) {
  return view === "claims" || view === "claim-live";
}

/** Coordinates one cancellable background read with explicit sector refreshes.
 * No response cache, transport or automatic request retries are added. */
export function createBackgroundRefresh(run: (signal: AbortSignal) => Promise<void>, canStart: () => boolean) {
  type Job = { controller: AbortController; promise: Promise<void> };
  let current: Job | null = null;
  function refresh(): Promise<void> {
    if (current) return current.promise;
    if (!canStart()) return Promise.resolve();
    const job: Job = { controller: new AbortController(), promise: Promise.resolve() };
    current = job;
    job.promise = Promise.resolve().then(() => {
      job.controller.signal.throwIfAborted();
      return run(job.controller.signal);
    }).finally(() => { if (current === job) current = null; });
    return job.promise;
  }
  async function stop() {
    const job = current;
    if (!job) return;
    job.controller.abort();
    await job.promise.catch(() => undefined);
  }
  return { refresh, stop };
}
