// Treatment plan app client. Calls the app's own JSON API under /treatment-plan/api/ with the
// connector's bearer token (PLANS_AGENT_TOKEN, from Secret Manager; the plan app holds only its SHA-256). The app
// only accepts that token on /api/ routes and refuses DELETE with it. Never logs the token or
// any response body (both can hold patient details).

export class PlansError extends Error {}

export class PlansClient {
  constructor(private base: string, private token: string) {}

  async call<T = any>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
    // Both zones set trailingSlash, so a path without one costs a 308 that drops the body.
    const [p, q] = path.split("?");
    const url = `${this.base}/api${p.endsWith("/") ? p : p + "/"}${q ? "?" + q : ""}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        redirect: "manual",
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new PlansError("Could not reach the treatment plan app.");
    }
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (res.status === 401) {
      throw new PlansError("The plan app refused the connector's token. PLANS_AGENT_TOKEN_SHA256 on Vercel must be the fingerprint of the token in Secret Manager (see README, bash show-token-hash.sh).");
    }
    if (res.status >= 300 && res.status < 400) {
      throw new PlansError(`The plan app redirected the request (${res.status}). Check PLANS_BASE_URL.`);
    }
    if (!res.ok) throw new PlansError(data?.error ? String(data.error) : `The plan app answered ${res.status}.`);
    if (data === null) throw new PlansError("The plan app did not answer with data.");
    return data as T;
  }
}
