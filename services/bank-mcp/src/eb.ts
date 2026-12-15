import { createSign, createHmac, timingSafeEqual } from "node:crypto";

// Enable Banking (enablebanking.com): an FCA-recognised Open Banking provider. Its free
// "restricted mode" reads only accounts the owner has linked to our own application, which is
// all we need. Every request carries a short JWT signed with the application's private key.
const API = "https://api.enablebanking.com";

export class BankError extends Error {}

export class EnableBanking {
  constructor(private appId: string, private privateKey: string) {}

  private jwt(): string {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const head = b64({ typ: "JWT", alg: "RS256", kid: this.appId });
    const body = b64({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 });
    const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(this.privateKey, "base64url");
    return `${head}.${body}.${sig}`;
  }

  async call<T = any>(method: string, path: string, body?: object): Promise<T> {
    const res = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${this.jwt()}`, "Content-Type": "application/json", Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      // The provider's message only (never our key or the request): enough to see what went wrong.
      let msg = text.slice(0, 300);
      try { const j = JSON.parse(text); msg = j.message || j.error || msg; } catch { /* plain text */ }
      if (res.status === 401 || res.status === 403) throw new BankError(`The bank connection was refused (${res.status}): ${msg}. The consent may have expired: relink with link_bank.`);
      throw new BankError(`Enable Banking returned ${res.status}: ${msg}`);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }
}

// The link flow's state travels through the bank and back, so it is signed rather than kept in
// memory (Cloud Run can stop the instance between the link and the return).
export function signState(data: object, key: string): string {
  const p = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${p}.${createHmac("sha256", key).update(p).digest("base64url")}`;
}

export function readState<T>(state: string, key: string): T | null {
  const [p, s] = String(state).split(".");
  if (!p || !s) return null;
  const want = Buffer.from(createHmac("sha256", key).update(p).digest("base64url"));
  const got = Buffer.from(s);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const data = JSON.parse(Buffer.from(p, "base64url").toString());
  return data.exp && Date.now() > data.exp ? null : data;
}

// Linked sessions (bank, session id, accounts, consent end) live in one Secret Manager secret,
// so they survive restarts and nothing is kept on disk. Reached with the service's own identity.
export interface Link { session_id: string; bank: string; psu_type: string; valid_until: string; linked_at: string; accounts: { uid: string; name?: string; currency?: string; ref?: string }[] }

export class LinkStore {
  private cache: Link[] | null = null;
  constructor(private project: string, private secret: string) {}

  private async token(): Promise<string> {
    const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" } }).catch(() => null);
    if (!r?.ok) throw new BankError("Could not get a Google Cloud token for Secret Manager.");
    return (await r.json() as any).access_token;
  }

  async all(): Promise<Link[]> {
    if (this.cache) return this.cache;
    const r = await fetch(`https://secretmanager.googleapis.com/v1/projects/${this.project}/secrets/${this.secret}/versions/latest:access`, { headers: { Authorization: `Bearer ${await this.token()}` } });
    if (r.status === 404) return (this.cache = []);
    if (!r.ok) throw new BankError(`Could not read the linked banks list (${r.status}).`);
    const data = Buffer.from((await r.json() as any).payload.data, "base64").toString();
    return (this.cache = JSON.parse(data || "[]"));
  }

  async save(links: Link[]): Promise<void> {
    const r = await fetch(`https://secretmanager.googleapis.com/v1/projects/${this.project}/secrets/${this.secret}:addVersion`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ payload: { data: Buffer.from(JSON.stringify(links)).toString("base64") } }),
    });
    if (!r.ok) throw new BankError(`Could not save the linked banks list (${r.status}).`);
    this.cache = links;
  }
}
