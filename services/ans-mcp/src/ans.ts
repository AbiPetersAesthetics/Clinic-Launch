// ANS portal client. ANS has no public API, so this signs in to portal.aestheticnursesoftware.com
// with a dedicated staff login and uses the same requests the portal's own pages make (see
// endpoints.md). It keeps the session cookie in memory only and never logs or returns it, the
// password or any patient detail.

const BASE = "https://portal.aestheticnursesoftware.com";
const MIN_GAP_MS = 1000; // one request a second to ANS

export class AnsError extends Error {}

export class AnsClient {
  private cookies = new Map<string, string>();
  private csrf = "";
  private last = 0;
  private loggingIn: Promise<void> | null = null;

  constructor(private email: string, private password: string) {}

  private cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private keep(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }

  private async wait() {
    const gap = this.last + MIN_GAP_MS - Date.now();
    if (gap > 0) await new Promise((r) => setTimeout(r, gap));
    this.last = Date.now();
  }

  private async raw(path: string, init: RequestInit = {}): Promise<Response> {
    await this.wait();
    const headers = new Headers(init.headers);
    if (this.cookies.size) headers.set("Cookie", this.cookieHeader());
    headers.set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 AbiPetersSkinClinic-ANS-Connector/1.1");
    const res = await fetch(BASE + path, { ...init, headers, redirect: "manual" });
    this.keep(res);
    return res;
  }

  private static token(html: string) {
    const m = html.match(/name="_token"\s+value="([^"]+)"/) || html.match(/<meta name="csrf-token" content="([^"]+)"/);
    return m ? m[1] : "";
  }

  async login() {
    if (this.loggingIn) return this.loggingIn;
    this.loggingIn = (async () => {
      this.cookies.clear();
      const page = await this.raw("/login");
      const token = AnsClient.token(await page.text());
      if (!token) throw new AnsError("ANS sign-in page has changed: no CSRF token found.");
      const body = new URLSearchParams({ _token: token, email: this.email, password: this.password, remember: "on" });
      const res = await this.raw("/login", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      const to = res.headers.get("location") || "";
      if (res.status !== 302 || /\/login/.test(to)) throw new AnsError("ANS sign-in failed. Check the connector login in Secret Manager.");
      const home = await this.raw("/dashboard");
      this.csrf = AnsClient.token(await home.text());
    })().finally(() => { this.loggingIn = null; });
    return this.loggingIn;
  }

  // GET or POST, signing in first or again when the session has expired.
  // Prescriptions are the prescriber's alone (owner, 15 Dec 2026): never read or changed here.
  private static blocked(path: string) {
    return /^\/(prescriptions?|prescription-[a-z-]+|prescribers?|pharmacy)(\/|\?|$)/i.test(path) || /prescri/i.test(path.split("?")[0]);
  }

  async request(path: string, opts: { method?: string; json?: unknown; form?: Record<string, string | string[]>; accept?: "json" | "html" } = {}, retried = false): Promise<string> {
    if (AnsClient.blocked(path)) throw new AnsError("Prescriptions are off limits for this connector.");
    if (!this.cookies.size) await this.login();
    const headers: Record<string, string> = { "X-Requested-With": "XMLHttpRequest", Accept: opts.accept === "html" ? "text/html" : "application/json" };
    let body: string | undefined;
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-TOKEN"] = this.csrf;
      const x = this.cookies.get("XSRF-TOKEN");
      if (x) headers["X-XSRF-TOKEN"] = decodeURIComponent(x);
      body = JSON.stringify(opts.json);
    } else if (opts.form) {
      // Laravel form posts: _token in the body, PUT/PATCH/DELETE sent as POST with _method.
      const f = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.form)) for (const x of [v].flat()) f.append(k, x);
      if (!f.has("_token")) f.set("_token", this.csrf);
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      headers["X-CSRF-TOKEN"] = this.csrf;
      body = f.toString();
    }
    const res = await this.raw(path, { method: opts.method || (body ? "POST" : "GET"), headers, body });
    const loc = res.headers.get("location") || "";
    if ((res.status === 302 && /\/login/.test(loc)) || res.status === 401 || res.status === 419) {
      if (retried) throw new AnsError("ANS session could not be renewed.");
      await this.login();
      return this.request(path, opts, true);
    }
    if (res.status >= 400) throw new AnsError(`ANS returned ${res.status} for ${path.split("?")[0]}. The page may have changed.`);
    return res.text();
  }

  async json<T = any>(path: string): Promise<T> {
    const t = await this.request(path);
    try { return JSON.parse(t) as T; } catch { throw new AnsError(`ANS did not return JSON for ${path.split("?")[0]}. The page may have changed.`); }
  }

  html(path: string) {
    return this.request(path, { accept: "html" });
  }
}
