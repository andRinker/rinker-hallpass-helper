// Pass history: what happened to each pass, newest first, kept in this browser. Passes that worked and passes
// that didn't, with the helper's own explanation for the ones that didn't.
export const HISTORY_LIMIT = 100;

// kind says what happened. `ok` ones worked (or were handled by you); the rest didn't, and `why` says why.
export const KINDS = {
  made: { ok: true, text: "Pass made" },
  waiting: { ok: true, text: "Pass made, waiting in HallPass's line" },
  ended: { ok: true, text: "Pass ended" },
  cancelled: { ok: true, text: "Waiting pass cancelled" },
  cleared: { ok: true, text: "Pass ended in HallPass by hand" },
  skipped: { ok: false, text: "Skipped by HallPass" },
  "not-made": { ok: false, text: "Pass not made" },
  "not-ended": { ok: false, text: "Pass not ended" },
};

// `by` is who ended it: "time" (the timer), "back" (the Back button) or "hand" (in HallPass itself).
export function historyEntry({ kind, label = "", destination = "", why = "", minutes, by, captureId, captureNote }, now = Date.now()) {
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    at: now,
    kind,
    ok: KINDS[kind]?.ok ?? false,
    label,
    destination,
    ...(why ? { why } : {}),
    ...(Number.isFinite(minutes) ? { minutes } : {}),
    ...(by ? { by } : {}),
    ...(captureId ? { captureId } : {}),
    ...(captureNote ? { captureNote } : {}),
  };
}

export function addHistory(history = [], entry, limit = HISTORY_LIMIT) {
  return [entry, ...history].slice(0, limit);
}

const BY = { time: "time was up", back: "you pressed Back", hand: "ended in HallPass by hand" };

// One line saying what happened, then the reason when it didn't work.
export function describeEntry(e) {
  const base = KINDS[e.kind]?.text ?? "Something happened";
  const parts = [];
  if (e.kind === "ended") {
    if (e.by && BY[e.by]) parts.push(BY[e.by]);
    if (Number.isFinite(e.minutes)) parts.push(`${e.minutes} min`);
  } else if (Number.isFinite(e.minutes) && e.kind === "cleared") {
    parts.push(`${e.minutes} min`);
  }
  return { headline: parts.length ? `${base} (${parts.join(", ")})` : base, why: e.why ?? "" };
}
