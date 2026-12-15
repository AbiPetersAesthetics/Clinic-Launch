// QuickBooks Online client for a UK company. Intuit's own Claude connector is not offered in the
// UK, but the QuickBooks Online Accounting API is, so this connector signs in with OAuth 2 through
// our own Intuit developer app. The refresh token and company (realm) id live in Secret Manager
// (secret qbo-tokens) and are rotated there whenever Intuit issues a new refresh token. Nothing
// secret is ever logged or returned.
import { SecretManagerServiceClient } from "@google-cloud/secret-manager";

const AUTH_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const API = "https://quickbooks.api.intuit.com/v3/company";
const MINOR = "75";
export const SCOPE = "com.intuit.quickbooks.accounting";

export class QboError extends Error {}

interface Tokens { realmId: string; refresh_token: string }

export class Qbo {
  private sm = new SecretManagerServiceClient();
  private access = "";
  private accessExpires = 0;
  private tokens: Tokens | null = null;
  private refreshing: Promise<void> | null = null;

  constructor(private project: string, private clientId: string, private clientSecret: string, private redirectUri: string) {}

  private secretName() { return `projects/${this.project}/secrets/qbo-tokens`; }

  authUrl(state: string) {
    const q = new URLSearchParams({ client_id: this.clientId, response_type: "code", scope: SCOPE, redirect_uri: this.redirectUri, state });
    return `${AUTH_URL}?${q}`;
  }

  private basic() { return "Basic " + Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64"); }

  private async saveTokens(t: Tokens) {
    await this.sm.addSecretVersion({ parent: this.secretName(), payload: { data: Buffer.from(JSON.stringify(t)) } });
    this.tokens = t;
  }

  private async loadTokens(): Promise<Tokens> {
    if (this.tokens) return this.tokens;
    try {
      const [v] = await this.sm.accessSecretVersion({ name: `${this.secretName()}/versions/latest` });
      const t = JSON.parse(v.payload?.data?.toString() || "{}");
      if (!t.refresh_token || !t.realmId) throw new Error();
      this.tokens = t;
      return t;
    } catch {
      throw new QboError("QuickBooks is not connected yet. Open the connector's /connect link to sign in.");
    }
  }

  private async token(body: URLSearchParams) {
    const res = await fetch(TOKEN_URL, { method: "POST", headers: { Authorization: this.basic(), Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) throw new QboError("QuickBooks sign-in failed or has expired. Open the connector's /connect link to sign in again.");
    return j as { access_token: string; refresh_token: string; expires_in: number };
  }

  async exchangeCode(code: string, realmId: string) {
    const j = await this.token(new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: this.redirectUri }));
    await this.saveTokens({ realmId, refresh_token: j.refresh_token });
    this.access = j.access_token;
    this.accessExpires = Date.now() + (j.expires_in - 120) * 1000;
  }

  private async ensureAccess() {
    if (this.access && Date.now() < this.accessExpires) return;
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const t = await this.loadTokens();
      const j = await this.token(new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refresh_token }));
      if (j.refresh_token && j.refresh_token !== t.refresh_token) await this.saveTokens({ realmId: t.realmId, refresh_token: j.refresh_token });
      this.access = j.access_token;
      this.accessExpires = Date.now() + (j.expires_in - 120) * 1000;
    })().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  // path is relative to the company, for example "query", "reports/ProfitAndLoss" or "invoice".
  async call(method: string, path: string, params: Record<string, string> = {}, body?: unknown, retried = false): Promise<any> {
    await this.ensureAccess();
    const t = await this.loadTokens();
    const q = new URLSearchParams({ minorversion: MINOR, ...params });
    const res = await fetch(`${API}/${t.realmId}/${path}?${q}`, {
      method,
      headers: { Authorization: `Bearer ${this.access}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !retried) { this.access = ""; return this.call(method, path, params, body, true); }
    const tid = res.headers.get("intuit_tid") || "";
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || j.Fault) {
      const e = j.Fault?.Error?.[0];
      // intuit_tid lets Intuit support trace the request. It holds no customer data.
      console.error(`qbo error status=${res.status} intuit_tid=${tid}`);
      throw new QboError(`QuickBooks ${res.status}: ${e ? `${e.Message}. ${e.Detail || ""}` : "request failed"} (intuit_tid ${tid || "none"})`.trim());
    }
    return j;
  }
}
