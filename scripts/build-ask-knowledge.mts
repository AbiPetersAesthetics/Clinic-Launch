// Builds the knowledge pack behind ALFRED's "Ask" box on Today.
//
//   npx -y tsx scripts/build-ask-knowledge.mts ../abi-peters-skin-clinic
//
// Reads the website repo (prices, treatment pages, FAQs, memberships, clinic
// details) and writes artifacts/api-server/src/knowledge/ask-knowledge.md.
// The API adds live ALFRED data (menu, competitor prices) at question time.
// Rebuild whenever prices or treatment pages change (owner, 18 Dec 2026).
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const site = resolve(process.argv[2] ?? "../abi-peters-skin-clinic");
const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, "../artifacts/api-server/src/knowledge/ask-knowledge.md");
const read = (p: string) => readFileSync(join(site, p), "utf8");
const json = (p: string) => JSON.parse(read(p));
const strip = (s: string) => s.replace(/[\u2013\u2014]/g, ", ");
const out: string[] = [];
const h = (t: string) => out.push(`\n## ${t}\n`);

out.push(`# Abi Peters Skin Clinic: knowledge pack for ALFRED Ask
Built ${new Date().toISOString().slice(0, 10)} from the website repo (prices, treatment pages, FAQs, memberships, clinic details).
All prices include VAT. Winchester has two price lists: FOUNDERS (anyone who booked a consultation, skin analysis or treatment at either clinic before 8 December 2026; their Winchester diary appointments carry FOUNDER at the start of the note) and USUAL (everyone else). Bedhampton has one list.
A blank price means the item is not offered at that clinic.`);

// 1. Prices, three lists side by side.
const cp = await import(pathToFileURL(join(site, "treatment-plan-app/lib/clinic-prices.ts")).href);
const lists = cp.priceLists();
type Row = { title: string; category: string; duration: string; f?: string; w?: string; b?: string };
const rows = new Map<string, Row>();
for (const [key, col] of [["winchesterFounders", "f"], ["winchester", "w"], ["bedhampton", "b"]] as const) {
  for (const t of lists.treatments[key]) {
    const r = rows.get(t.title) ?? { title: t.title, category: t.category, duration: t.duration };
    (r as any)[col] = t.price;
    rows.set(t.title, r);
  }
}
h("Treatment prices (Winchester founders | Winchester usual | Bedhampton | length)");
let cat = "";
for (const r of [...rows.values()]) {
  if (r.category !== cat) { cat = r.category; out.push(`\n### ${cat}`); }
  out.push(`- ${r.title}: founders ${r.f ?? "-"} | usual ${r.w ?? "-"} | Bedhampton ${r.b ?? "-"} | ${r.duration}`);
}

h("Prescription-only treatments (internal prices, never for public copy)");
const pr = new Map<string, any>();
for (const [key, col] of [["winchesterFounders", "f"], ["winchester", "w"], ["bedhampton", "b"]] as const) {
  for (const p of lists.prescription[key]) {
    const r = pr.get(p.id) ?? { name: p.name, areas: p.areas, note: p.note, duration: p.duration };
    r[col] = p.price;
    pr.set(p.id, r);
  }
}
for (const r of pr.values()) out.push(`- ${r.name} (${r.areas}): founders ${r.f || "-"} | usual ${r.w || "-"} | Bedhampton ${r.b || "-"} | ${r.duration}. ${r.note ?? ""}`);

// 2. Skincare products.
const catalogue = json("treatment-plan-app/lib/catalogue.json");
h("Skincare products (same price at both clinics)");
for (const p of catalogue.products) out.push(`- ${p.brand ?? ""} ${p.title}${p.size ? ` ${p.size}` : ""}: ${p.price}${p.rrp ? ` (RRP ${p.rrp})` : ""}. ${p.category ?? ""}`);

// 3. Memberships.
const mem = json("src/_data/memberships.json");
h("Memberships");
out.push(`Internal note: ${mem.note}`);
out.push(`Winchester only: the unlisted /winchester-membership/ page prices the Frown Free Club at Elite £1,040 upfront or Plus £89 a month (four treatment visits a year). Sent to individual Winchester patients as one link only.`);
for (const g of mem.groups ?? []) {
  out.push(`\n### ${g.category}\n${g.summary ?? ""} ${g.footnote ?? ""}`);
  for (const p of g.plans ?? []) out.push(`- ${p.name}: ${p.price}; ${p.billing}; ${p.sessions}; ${p.term}. ${p.priceNote ?? ""} Perks: ${(p.perks ?? []).join(", ")}`);
}

// 4. Clinic details and general FAQs.
h("Clinic details");
const nap = json("src/_data/nap.json");
delete nap._comment;
out.push("```json\n" + JSON.stringify(nap, null, 1) + "\n```");
h("General FAQs");
const faqs = json("src/_data/faqs.json");
for (const [group, list] of Object.entries<any>(faqs)) {
  if (!Array.isArray(list)) continue;
  out.push(`\n### ${group}`);
  for (const f of list) out.push(`Q: ${f.q}\nA: ${f.a}`);
}

// 5. Treatment and concern pages, in full.
for (const dir of ["treatments", "concerns"]) {
  h(dir === "treatments" ? "Treatment pages (full text)" : "Skin concern pages (full text)");
  for (const f of readdirSync(join(site, "src/content", dir)).filter((f) => f.endsWith(".md")).sort()) {
    out.push(`\n### ${dir}/${f}\n` + read(`src/content/${dir}/${f}`).replace(/\n{3,}/g, "\n\n"));
  }
}
h("Plain copy at the top of each treatment page");
out.push(read("src/_data/plainCopy.js"));

// 6. Internal pricing and compliance notes.
for (const [title, p] of [
  ["Winchester opening prices and POM diary prices", "ans-winchester-opening-prices.md"],
  ["Compliance checklist", "COMPLIANCE-CHECKLIST.md"],
] as const) {
  if (!existsSync(join(site, p))) continue;
  h(title);
  out.push(read(p));
}

mkdirSync(dirname(outPath), { recursive: true });
const text = strip(out.join("\n")) + "\n";
writeFileSync(outPath, text);
console.log(`Wrote ${outPath}: ${text.length} characters, ${rows.size} treatments, ${pr.size} prescription items, ${catalogue.products.length} products.`);
