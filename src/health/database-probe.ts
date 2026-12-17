/**
 * Answers within a deadline while running at most one check at a time. The deadline only
 * bounds the response; the check itself is bounded by the pool and query timeouts.
 */
export class DatabaseProbe {
  private inFlight: Promise<boolean> | undefined;

  constructor(
    private readonly check: () => Promise<void>,
    private readonly deadlineMs: number,
  ) {}

  async isUp(): Promise<boolean> {
    this.inFlight ??= this.check()
      .then(
        () => true,
        () => false,
      )
      .finally(() => (this.inFlight = undefined));

    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), this.deadlineMs);
    });
    try {
      return await Promise.race([this.inFlight, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }
}
