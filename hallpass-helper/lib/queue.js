// The teacher's own line: who goes next, and when the helper may send them.
import { findStudents, shortLabels } from "./names.js";

const fullName = (s) => `${s.first} ${s.last}`.trim();
const sameStudent = (a, b) => fullName(a).toLowerCase() === fullName(b).toLowerCase();

// Roster students matching what's typed, with their short labels. Nothing until something is typed.
export function suggestions(roster, text, limit = 12) {
  if (!text.trim()) return [];
  const labels = shortLabels(roster);
  const withLabels = roster.map((s, i) => ({ student: { first: s.first, last: s.last }, label: labels[i] }));
  const found = new Set(findStudents(roster, text));
  return withLabels
    .filter((_, i) => found.has(roster[i]))
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, limit);
}

// What pressing Enter adds: the one roster match, or the name exactly as typed when no one matches.
// Several matches means the teacher has to pick.
export function studentFromText(roster, text) {
  const typed = text.trim().replace(/\s+/g, " ");
  if (!typed) return { ok: false, reason: "empty" };
  const matches = suggestions(roster, typed, Infinity);
  if (matches.length === 1) return { ok: true, ...matches[0] };
  if (matches.length > 1) return { ok: false, reason: "several", count: matches.length };
  let first;
  let last;
  if (typed.includes(",")) {
    [last, first] = typed.split(",", 2).map((s) => s.trim());
  } else {
    const [head, ...rest] = typed.split(" ");
    [first, last] = [head, rest.join(" ")];
  }
  if (!first) [first, last] = [last, ""];
  return { ok: true, student: { first, last }, label: fullName({ first, last }) };
}

// Who's already waiting or out, so the same student isn't lined up twice.
export function alreadyListed({ queue = [], outPasses = [] }, student) {
  if (queue.some((e) => sameStudent(e.student, student))) return "queue";
  if (outPasses.some((p) => sameStudent(p.student, student))) return "out";
  return null;
}

export function queueEntry({ student, label, destination }, now = Date.now()) {
  return {
    id: crypto.randomUUID(),
    student: { first: student.first, last: student.last },
    label: label || fullName(student),
    destination: destination ?? "",
    addedAt: now,
  };
}

// The student to send now, or null. Only one at a time is sent, and only while fewer than
// `maxOut` of the helper's passes are open.
export function nextToSend({ queue = [], outPasses = [], maxOut = 1, queuePaused = false }) {
  if (queuePaused || !queue.length) return null;
  return outPasses.length < Math.max(1, maxOut) ? queue[0] : null;
}

// A change to the queue or the Out now list, worked out from the lists as they are right now.
// Returns { patch } to save, or { error } when nothing should change.
export function applyEdit(settings, edit) {
  const { queue = [], outPasses = [] } = settings;
  switch (edit?.op) {
    case "add": {
      const student = edit.entry?.student;
      if (typeof student?.first !== "string" || typeof student?.last !== "string") return { error: "bad-entry" };
      const where = alreadyListed(settings, student);
      return where ? { error: where } : { patch: { queue: [...queue, edit.entry] } };
    }
    case "move": {
      const i = queue.findIndex((e) => e.id === edit.id);
      const j = i + edit.by;
      if (i < 0 || j < 0 || j >= queue.length) return { error: "no-move" };
      const next = [...queue];
      [next[i], next[j]] = [next[j], next[i]];
      return { patch: { queue: next } };
    }
    case "remove":
      return { patch: { queue: queue.filter((e) => e.id !== edit.id) } };
    case "clear-pass":
      return { patch: { outPasses: outPasses.filter((p) => p.id !== edit.id) } };
    // Students skipped because HallPass blocked them (daily limit): back to the front of the line, or dismissed.
    case "retry-skipped": {
      const item = (settings.skippedPasses ?? []).find((x) => x.id === edit.id);
      if (!item) return { error: "gone" };
      const rest = (settings.skippedPasses ?? []).filter((x) => x.id !== edit.id);
      const where = alreadyListed(settings, item.student);
      if (where) return { patch: { skippedPasses: rest }, error: where };
      const entry = queueEntry({ student: item.student, label: item.label, destination: item.destination });
      return { patch: { skippedPasses: rest, queue: [entry, ...queue] } };
    }
    case "dismiss-skipped":
      return { patch: { skippedPasses: (settings.skippedPasses ?? []).filter((x) => x.id !== edit.id) } };
    case "clear-history":
      return { patch: { passHistory: [] } };
    case "clear-skipped":
      return { patch: { skippedPasses: [] } };
    default:
      return { error: "unknown" };
  }
}

export const isWaitingPass = (pass) => pass?.status === "waiting" || !pass?.startedAt;

export const endsAt = (pass, minutes) => (isWaitingPass(pass) ? Infinity : pass.startedAt + minutes * 60000);

export const destinationKey = (destination) => String(destination ?? "").trim().toLowerCase();

// How long this pass may last: its destination's own time if the teacher set one, else the usual time.
export function minutesFor({ autoEndMinutes = 7, endMinutesByDestination = {} } = {}, pass) {
  const own = Number(endMinutesByDestination?.[destinationKey(pass?.destination)]);
  return own > 0 ? own : autoEndMinutes;
}

// Passes whose time is up and haven't already failed to end. Waiting passes never time out until Active.
export function dueToEnd(settings, now = Date.now()) {
  const { outPasses = [] } = settings;
  return outPasses.filter((p) => !p.endFailed && !isWaitingPass(p) && endsAt(p, minutesFor(settings, p)) <= now);
}

// Reconciles tracked passes against what is currently visible under "My passes" on campus.goguardian.com:
//  - Promotes a waiting pass to active (starting its timer now) as soon as HallPass moves it to Active.
//  - Clears an active or waiting pass that disappeared (e.g. ended or rejected manually in HallPass),
//    respecting a creation grace period and skipping reconciliation whenever filters/collapse hide cards.
export function reconcilePasses(
  outPasses = [],
  screen = {},
  { now = Date.now(), graceMs = 12000, lane = "hallpass" } = {},
) {
  if (!outPasses.length || !screen?.supported || screen.filtered) {
    return { outPasses, promoted: [], cleared: [], changed: false };
  }
  const states = screen.states ?? {};
  const next = [];
  const promoted = [];
  const cleared = [];

  for (const pass of outPasses) {
    const seen = states[pass.id];
    if (isWaitingPass(pass)) {
      if (seen === "active") {
        const updated = { ...pass, status: "active", startedAt: now, blockerLabel: "", etaText: "", endFailed: undefined };
        next.push(updated);
        promoted.push(updated);
      } else if (
        seen === "missing" &&
        !screen.requestsCollapsed &&
        now - (pass.queuedInHallPassAt ?? pass.startedAt ?? 0) >= graceMs
      ) {
        cleared.push(pass);
      } else {
        next.push(pass);
      }
    } else {
      const sameLane = pass.lane === "hallpass" || (!pass.lane && lane === "hallpass");
      if (sameLane && seen === "missing" && now - pass.startedAt >= graceMs) {
        cleared.push(pass);
      } else {
        next.push(pass);
      }
    }
  }

  return {
    outPasses: next,
    promoted,
    cleared,
    changed: promoted.length > 0 || cleared.length > 0,
  };
}
