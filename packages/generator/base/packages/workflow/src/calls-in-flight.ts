/**
 * What the code of a transaction block started and that has not ended. A block ends only once
 * nothing runs in it any more: a step left running would write after the commit, or survive the
 * rollback.
 */
export class CallsInFlight {
  private readonly calls = new Set<Promise<unknown>>();

  get some() {
    return this.calls.size > 0;
  }

  /** Counted out before the code that awaits it goes on: this handler is the first it has. */
  track<T>(call: Promise<T>): Promise<T> {
    this.calls.add(call);
    const ended = () => void this.calls.delete(call);
    call.then(ended, ended);
    return call;
  }

  async ended() {
    while (this.some) {
      await Promise.allSettled(this.calls);
    }
  }
}
