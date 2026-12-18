// Work lists and notes: see lib/work.ts.
import { Router } from "express";
import { workList, listNotes, addNote, setNote, notesSummary, workDashboard, KINDS, nextRun } from "../lib/work";
import { planAppConnected, refreshFromPlanApp, setOrderStep } from "../lib/plan-app";
import { latestBoardRow } from "../lib/board-data";

const router = Router();
const pid = (req: any) => Number(req.params.projectId) || 1;
const wrap = (fn: (req: any) => Promise<any>) => async (req: any, res: any) => {
  try { res.json(await fn(req)); } catch (err: any) { res.status(err?.status ?? 500).json({ error: err?.message ?? "Something went wrong." }); }
};

router.get("/projects/:projectId/work/:kind", wrap((req) => workList(pid(req), String(req.params.kind))));
router.get("/projects/:projectId/notes", wrap(async (req) => ({
  kinds: Object.values(KINDS).map((k) => ({ ...k, next: nextRun(k) })),
  notes: await listNotes(pid(req), { kind: req.query.kind ? String(req.query.kind) : undefined, ref: req.query.ref ? String(req.query.ref) : undefined, status: req.query.status ? String(req.query.status) : undefined }),
})));
// Refresh (owner, 18 Dec 2026): pulls the plans and the Skincare list from the plan app now.
router.get("/projects/:projectId/plan-app", wrap(async () => ({ connected: planAppConnected() })));
router.post("/projects/:projectId/refresh", wrap(async (req) => (planAppConnected() ? { connected: true, ...(await refreshFromPlanApp(pid(req))) } : { connected: false })));
// Move a skincare order on one step: paid, ordered, arrived or collected.
router.post("/projects/:projectId/orders/:ref/step", wrap(async (req) => setOrderStep(pid(req), String(req.params.ref), String(req.body?.step), req.body?.author === "Abi" ? "Abi" : "David", typeof req.body?.who === "string" ? req.body.who.slice(0, 60) : undefined)));
// Everyone who got in touch (owner, 18 Dec 2026: "I'm not fully convinced all of our patients are
// being pulled into ALFRED"). The whole contact list from the diary desk's sweep of every channel,
// answered or not, so nobody is only visible when they have been flagged.
router.get("/projects/:projectId/contacts", wrap(async (req) => (await latestBoardRow(pid(req), "contacts")) ?? { people: [] }));
router.get("/projects/:projectId/work-dashboard", wrap((req) => workDashboard(pid(req))));
router.get("/projects/:projectId/notes-summary", wrap((req) => notesSummary(pid(req))));
router.post("/projects/:projectId/notes", wrap(async (req) => ({ note: await addNote(pid(req), req.body) })));
router.post("/projects/:projectId/notes/:id", wrap(async (req) => { await setNote(pid(req), Number(req.params.id), String(req.body?.action)); return { ok: true }; }));

export default router;
