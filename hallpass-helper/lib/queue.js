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
//  - Never believes a single "missing" look. A pass is only cleared when it is missing on one look and still
//    missing on a later look at least `confirmMs` afterwards, with no look in between that saw it or that
//    couldn't read the page. A page that is mid-refresh, asleep or showing something else therefore can't
//    make the helper think a student's pass was ended when it wasn't.
export function reconcilePasses(
  outPasses = [],
  screen = {},
  { now = Date.now(), graceMs = 12000, confirmMs = 20000, lane = "hallpass" } = {},
) {
  if (!outPasses.length) return { outPasses, promoted: [], cleared: [], changed: false };
  if (!screen?.supported || screen.filtered) {
    // A look that couldn't read the page restarts the "missing" count for every pass.
    const reset = outPasses.map(forgetMissing);
    const changed = reset.some((p, i) => p !== outPasses[i]);
    return { outPasses: changed ? reset : outPasses, promoted: [], cleared: [], changed };
  }
  const states = screen.states ?? {};
  // "missing" (home page: its card isn't there) and "ended" (Hallway page: its row says Ended) both count as gone.
  // "unknown" (Hallway page: not listed, which proves nothing) is a look that can't tell, like an unreadable page.
  const goneOn = (id) => states[id] === "missing" || states[id] === "ended";
  const next = [];
  const promoted = [];
  const cleared = [];
  let changed = false;

  // Decides one pass that looks missing: first sighting is only noted, a later one (>= confirmMs) clears it.
  const missingAgain = (pass) => {
    if (!Number.isFinite(pass.missingSince)) {
      next.push({ ...pass, missingSince: now });
      changed = true;
    } else if (now - pass.missingSince >= confirmMs) {
      cleared.push(pass);
    } else {
      next.push(pass);
    }
  };
  const seenOrUnsure = (pass) => {
    const kept = forgetMissing(pass);
    if (kept !== pass) changed = true;
    next.push(kept);
  };

  for (const pass of outPasses) {
    const seen = states[pass.id];
    if (isWaitingPass(pass)) {
      if (seen === "active") {
        const updated = { ...forgetMissing(pass), status: "active", startedAt: now, blockerLabel: "", etaText: "", endFailed: undefined };
        next.push(updated);
        promoted.push(updated);
      } else if (
        goneOn(pass.id) &&
        !screen.requestsCollapsed &&
        now - (pass.queuedInHallPassAt ?? pass.startedAt ?? 0) >= graceMs
      ) {
        missingAgain(pass);
      } else {
        seenOrUnsure(pass);
      }
    } else {
      const sameLane = pass.lane === "hallpass" || (!pass.lane && lane === "hallpass");
      if (sameLane && goneOn(pass.id) && now - pass.startedAt >= graceMs) {
        missingAgain(pass);
      } else {
        seenOrUnsure(pass);
      }
    }
  }

  return {
    outPasses: next,
    promoted,
    cleared,
    changed: changed || promoted.length > 0 || cleared.length > 0,
  };
}

// The same pass without its "missing on an earlier look" note (and the very same object if it had none).
function forgetMissing(pass) {
  if (!("missingSince" in pass)) return pass;
  const { missingSince: _gone, ...rest } = pass;
  return rest;
}
