// Work lists and notes: see lib/work.ts.
import { Router } from "express";
import { workList, listNotes, addNote, setNote, notesSummary, workDashboard, KINDS, nextRun } from "../lib/work";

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
router.get("/projects/:projectId/work-dashboard", wrap((req) => workDashboard(pid(req))));
router.get("/projects/:projectId/notes-summary", wrap((req) => notesSummary(pid(req))));
router.post("/projects/:projectId/notes", wrap(async (req) => ({ note: await addNote(pid(req), req.body) })));
router.post("/projects/:projectId/notes/:id", wrap(async (req) => { await setNote(pid(req), Number(req.params.id), String(req.body?.action)); return { ok: true }; }));

export default router;
