// The engine: sends the next student in the teacher's queue to HallPass when a spot opens,
// and ends each pass once its time is up. Everything that clicks through HallPass runs here,
// one thing at a time, so the queue, the timers and the Back button never trip over each other.
import { loadSettings, saveSettings } from "./lib/storage.js";
import { capitalize, goGuardianTab, allGoGuardianTabs, hostOf, pageKind, popupWindowIds, siteName } from "./lib/tabs.js";
import { installBuiltin } from "./lib/builtin.js";
import { END_ORDER, METHODS, SEND_ORDER, chosenLane, endMethods, kindOfMacro, makeMethods, method, methodPlace, openerPlace } from "./lib/methods.js";
import { dueToEnd, endsAt, isWaitingPass, minutesFor, nextToSend, reconcilePasses } from "./lib/queue.js";
import { addHistory, historyEntry } from "./lib/history.js";
import { applyEvent, emptyWatch } from "./lib/watch.js";
import { addFrame, emptyRecording } from "./lib/bundle.js";

const WATCHED = ["queue", "queuePaused", "outPasses", "maxOut", "autoEndMinutes", "endMinutesByDestination", "macros"];

function setup() {
  // A steady heartbeat, in case Chrome put the helper to sleep between alarms.
  chrome.alarms.create("tick", { periodInMinutes: 0.5 });
  sync();
}
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  setup();
});
chrome.runtime.onStartup.addListener(setup);
chrome.alarms.onAlarm.addListener(() => sync());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && "learned" in changes) installBuiltin();
  if (area === "local" && WATCHED.some((k) => k in changes)) sync();
});
// Opening or reloading HallPass may be what the queue was waiting for.
chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (info.status === "complete" && hostOf(tab.url).endsWith("goguardian.com")) sync();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "end-now") {
    serial(() => endPassSafely(msg.id, { manual: true })).then(sendResponse, (err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }
  if (msg?.type === "hallpass-state-changed") {
    sync();
    sendResponse({ ok: true });
    return false;
  }
  if (msg?.type?.startsWith("watch-")) {
    watchMessage(msg, sender).then(sendResponse, (err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }
  if (msg?.type?.startsWith("record-")) {
    recordMessage(msg, sender).then(sendResponse, (err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  }
  return false;
});

// --- Watch mode: gathering what every GoGuardian page reports while the teacher shows the helper around ---
// Kept in session storage (memory only, gone when the browser closes) because it still has the names the
// teacher clicked. The side panel turns it into steps with the names taken out, and drops the rest.

const WATCH_KEY = "watch";
const getWatch = async () => (await chrome.storage.session.get({ [WATCH_KEY]: emptyWatch() }))[WATCH_KEY];
let watchChain = Promise.resolve();
// One change at a time, so two pages reporting together never overwrite each other.
function changeWatch(fn) {
  return (watchChain = watchChain.catch(() => {}).then(async () => {
    const state = await getWatch();
    const next = await fn(state);
    if (next && next !== state) await chrome.storage.session.set({ [WATCH_KEY]: next });
    return next ?? state;
  }));
}

const watchWords = async (goal) => {
  const s = await loadSettings();
  return { goal, keep: [s.school, s.teacherName, s.origin, ...s.destinations], roster: s.roster };
};

async function watchMessage(msg, sender) {
  if (msg.type === "watch-event") {
    const tab = sender.tab;
    if (!tab) return { ok: false };
    const page = { kind: pageKind(tab, await popupWindowIds()), host: hostOf(tab.url) };
    await changeWatch((state) => applyEvent(state, msg, page));
    return { ok: true };
  }
  if (msg.type === "watch-hello") {
    const state = await getWatch();
    return state.active ? { active: true, ...(await watchWords(state.goal)) } : { active: false };
  }
  if (msg.type === "watch-begin") {
    await changeWatch(() => ({ ...emptyWatch(), active: true, goal: msg.goal, startedAt: Date.now() }));
    const words = await watchWords(msg.goal);
    for (const tab of await allGoGuardianTabs()) chrome.tabs.sendMessage(tab.id, { type: "watch-start", ...words }).catch(() => {});
    return { ok: true };
  }
  if (msg.type === "watch-info") {
    const s = await getWatch();
    return { ok: true, active: s.active, goal: s.goal, steps: s.events.length, screens: Object.keys(s.screens).length, full: s.full, pages: [...new Set(s.events.map((e) => e.page.kind))] };
  }
  if (msg.type === "watch-end") {
    const state = await getWatch();
    for (const tab of await allGoGuardianTabs()) chrome.tabs.sendMessage(tab.id, { type: "watch-stop" }).catch(() => {});
    // Give each page a moment to hand over the last thing it was typing.
    await new Promise((r) => setTimeout(r, 700));
    const done = await getWatch();
    await changeWatch(() => emptyWatch());
    sync();
    return { ok: true, events: done.events.length >= state.events.length ? done.events : state.events, screens: done.screens, edges: done.edges, goal: state.goal };
  }
  return { ok: false };
}

// --- Scrubbed Flight Recorder: multi-frame session bundle stored only in memory (chrome.storage.session) ---

const RECORD_KEY = "recording";
const getRecording = async () => (await chrome.storage.session.get({ [RECORD_KEY]: emptyRecording() }))[RECORD_KEY];
let recordChain = Promise.resolve();
function changeRecording(fn) {
  return (recordChain = recordChain.catch(() => {}).then(async () => {
    const state = await getRecording();
    const next = await fn(state);
    if (next && next !== state) await chrome.storage.session.set({ [RECORD_KEY]: next });
    return next ?? state;
  }));
}

async function recordConfig(isPopup) {
  const s = await loadSettings();
  return {
    isPopup: !!isPopup,
    roster: s.roster,
    forbidden: [
      { value: s.school, replacement: "Sample School" },
      { value: s.teacherName, replacement: "Sample Teacher" },
      { value: s.origin, replacement: "Room 101" },
    ],
    macros: s.macros,
    lane: s.lane,
    outPasses: s.outPasses,
    queue: s.queue,
    destinations: s.destinations,
  };
}

async function recordMessage(msg, sender) {
  if (msg.type === "record-frame") {
    if (!msg.frame?.html) return { ok: false };
    await changeRecording((state) => addFrame(state, msg.frame));
    return { ok: true };
  }
  if (msg.type === "record-hello") {
    const state = await getRecording();
    if (!state.active) return { active: false };
    const popups = await popupWindowIds();
    const isPopup = !!(sender.tab && popups.has(sender.tab.windowId));
    return { active: true, settings: await recordConfig(isPopup) };
  }
  if (msg.type === "record-begin") {
    await changeRecording(() => ({ ...emptyRecording(), active: true, startedAt: Date.now() }));
    const popups = await popupWindowIds();
    const tabs = await allGoGuardianTabs();
    for (const tab of tabs) {
      const cfg = await recordConfig(popups.has(tab.windowId));
      chrome.tabs.sendMessage(tab.id, { type: "record-start", ...cfg }).catch(() => {});
    }
    return { ok: true, tabs: tabs.length };
  }
  if (msg.type === "record-info") {
    const s = await getRecording();
    return {
      ok: true,
      active: s.active,
      count: s.frames.length,
      dropped: s.dropped ?? 0,
      pages: [...new Set(s.frames.map((f) => f.meta?.host).filter(Boolean))],
      frames: s.active ? undefined : s.frames,
    };
  }
  if (msg.type === "record-end") {
    for (const tab of await allGoGuardianTabs()) {
      chrome.tabs.sendMessage(tab.id, { type: "record-stop" }).catch(() => {});
    }
    await new Promise((r) => setTimeout(r, 350));
    const done = await changeRecording((state) => ({ ...state, active: false }));
    return { ok: true, frames: done.frames ?? [], dropped: done.dropped ?? 0 };
  }
  if (msg.type === "record-clear") {
    await changeRecording(() => emptyRecording());
    return { ok: true };
  }
  return { ok: false };
}

// Adds a line to the pass history: what happened to a pass, and why when it didn't work. Never throws.
// `capture` is what captureFailure() answered: { captureId } or { captureNote }.
async function logHistory(fields) {
  try {
    const { passHistory = [] } = await loadSettings();
    await saveSettings({ passHistory: addHistory(passHistory, historyEntry(fields)) });
  } catch {
    // The history is a convenience; it must never get in the way of the queue.
  }
}

// --- one thing at a time ---

let chain = Promise.resolve();
const serial = (fn) => (chain = chain.catch(() => {}).then(fn));

// Many storage changes in a row only need one more look.
let lookQueued = false;
function sync() {
  if (lookQueued) return chain;
  lookQueued = true;
  return serial(async () => {
    lookQueued = false;
    await look();
  });
}

// Silently checks campus.goguardian.com (never steals tab focus) to promote waiting passes to Active
// and clear passes that were ended or rejected directly in HallPass.
async function reconcileHallPass(s) {
  if (!s.outPasses?.length) return s;
  const tab = await goGuardianTab({ kind: "hallpass" });
  // A look that couldn't read the page (no tab, asleep, busy, other page) is passed on as "unsupported", so
  // reconcilePasses restarts its two-look check instead of carrying an old "missing" note forward.
  const unreadable = { supported: false };
  const read = tab
    ? await chrome.tabs
        .sendMessage(tab.id, {
          type: "read-passes",
          passes: s.outPasses.map(({ id, student, destination }) => ({ id, student, destination })),
        })
        .catch(() => null)
    : null;
  const screen = read?.ok && read.supported ? read : unreadable;
  const now = Date.now();
  const res = reconcilePasses(s.outPasses, screen, { now, lane: chosenLane(s) });
  if (!res.changed) return s;
  await saveSettings({ outPasses: res.outPasses });
  for (const p of res.promoted) {
    notify("Pass active", `${p.label}'s pass is now active. ${minutesFor(s, p)}-minute timer started.`);
  }
  for (const p of res.cleared) {
    const what = isWaitingPass(p) ? "waiting pass was cleared" : "pass ended";
    notify("Pass cleared", `${p.label}'s ${what} in HallPass.`);
    // Name-free evidence of why the helper believed it, so a wrong call can be told apart from a right one.
    const gap = Number.isFinite(p.missingSince) ? Math.round((now - p.missingSince) / 1000) : null;
    const c = screen.counts;
    const evidence =
      (screen.page === "hallway"
        ? `The Hallway list showed it as Ended on two checks${gap != null ? ` ${gap} s apart` : ""}`
        : `Not on HallPass's list on two checks${gap != null ? ` ${gap} s apart` : ""}`) +
      (c ? `; the page was showing ${c.active} active and ${c.waiting} waiting passes` : "") +
      ".";
    await logHistory(
      isWaitingPass(p)
        ? { kind: "cancelled", label: p.label, destination: p.destination, why: `It left HallPass's waiting line (rejected or cancelled in HallPass). ${evidence}` }
        : { kind: "ended", label: p.label, destination: p.destination, minutes: Math.round((now - p.startedAt) / 60000), by: "hand", why: evidence },
    );
  }
  return loadSettings();
}

async function look() {
  // While the teacher is showing the helper around, nothing is sent or ended.
  if ((await getWatch()).active) return;
  let s = await loadSettings();
  s = await reconcileHallPass(s);
  await armEndAlarms(s);
  // End first, so a pass that's up frees its spot before the next student goes.
  for (const pass of dueToEnd(s)) await endPassSafely(pass.id);
  s = await loadSettings();
  s = await saveMethods(s);
  const next = nextToSend(s);
  if (next && Object.keys(makeMethods(s.macros)).length) await sendSafely(next);
  // A note like "Open HallPass so Ava can go" is stale once no one is waiting to go.
  else if (!next && !s.queuePaused && s.queueProblem) await saveSettings({ queueProblem: "" });
}

// One alarm per active open pass, at the moment its time is up. Waiting passes hold their timer until Active.
async function armEndAlarms(settings) {
  const { outPasses } = settings;
  const wanted = new Map(
    outPasses
      .filter((p) => !p.endFailed && !isWaitingPass(p))
      .map((p) => [`end:${p.id}`, endsAt(p, minutesFor(settings, p))]),
  );
  const existing = (await chrome.alarms.getAll()).filter((a) => a.name.startsWith("end:"));
  const current = new Set();
  for (const alarm of existing) {
    if (Math.abs((wanted.get(alarm.name) ?? 0) - alarm.scheduledTime) < 1000) current.add(alarm.name);
    else await chrome.alarms.clear(alarm.name);
  }
  for (const [name, when] of wanted) {
    if (!current.has(name) && when > Date.now()) chrome.alarms.create(name, { when });
  }
}

// Background tabs run timers slowly, so show the HallPass tab while it clicks through, then switch back.
// If HallPass has a window of its own, nothing the teacher is looking at changes.
async function inTab(tab, message) {
  const [previous] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
  const switching = previous && previous.id !== tab.id;
  if (switching) await chrome.tabs.update(tab.id, { active: true });
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    return null;
  } finally {
    if (switching) chrome.tabs.update(previous.id, { active: true }).catch(() => {});
  }
}

// Reasons to just try again on the next look, without bothering the teacher.
const TRY_LATER = new Set(["busy", "teaching"]);

function stuckText(result, name) {
  switch (result?.reason) {
    case "ambiguous":
      return "More than one student or button in HallPass matches, so the helper can't tell which is meant.";
    case "stuck":
      return `Got stuck at step ${result.step} (${result.label})${result.routes > 1 ? `, even after trying the other ${result.routes - 1 === 1 ? "way" : "ways"}` : ""}. Copy the page outline for Claude.`;
    case "not-taught":
    case "no-end-macro":
      return "The helper hasn't been taught that yet.";
    case undefined:
      return `Couldn't reach ${name}. Reload it.`;
    default:
      return `Something went wrong in ${name}.`;
  }
}

// A single "create" taught before there were several ways to make a pass moves into macros.make,
// where the page it's replayed on looks it up by kind.
async function saveMethods(s) {
  const create = s.macros.create;
  if (!create || s.macros.make?.[kindOfMacro(create)]) return s;
  await saveSettings({ macros: { ...s.macros, make: makeMethods(s.macros) } });
  return loadSettings();
}

const pick = (all, kind) => (all[kind] ? { [kind]: all[kind] } : {});

async function readyTab(place) {
  const tab = await goGuardianTab(place);
  if (!tab) return { state: "closed" };
  const pong = await chrome.tabs.sendMessage(tab.id, { type: "ping" }).catch(() => null);
  return { state: pong?.ok ? "ready" : "stale", tab };
}

// The first taught way to make a pass whose page is open, and a name for what to tell the teacher.
async function openMethod(methods, order = SEND_ORDER) {
  const taught = order.filter((kind) => methods[kind]);
  let stale = null;
  for (const kind of taught) {
    const place = methodPlace(kind, methods[kind]);
    const page = await readyTab(place);
    if (page.state === "ready") return { kind, tab: page.tab, name: siteName(place) };
    if (page.state === "stale") stale ??= { kind, name: siteName(place) };
    // The Create Pass window is closed: the home screen's Create Pass button can open it.
    const opener = openerPlace(methods[kind]);
    if (opener) {
      const home = await readyTab(opener);
      if (home.state === "ready") return { kind, name: siteName(place), opener: home.tab };
      if (home.state === "stale") stale ??= { kind, name: siteName(opener) };
    }
  }
  return { taught, stale };
}

// Clicks Create Pass on the home screen and waits for the window it opens.
async function openCreateWindow(homeTab, name, message) {
  const result = await inTab(homeTab, { type: "run-opener", ...message });
  if (!result?.ok) return { ok: false, why: stuckText(result, "the GoGuardian home screen") };
  for (let i = 0; i < 30; i++) {
    const page = await readyTab({ kind: "create" });
    if (page.state === "ready" && page.tab.status === "complete") {
      // A new window can still reload as it starts up, so let it settle and check it again.
      await new Promise((r) => setTimeout(r, 1500));
      const again = await readyTab({ kind: "create" });
      if (again.state === "ready" && again.tab.status === "complete") return { ok: true, tab: again.tab };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { ok: false, why: `${capitalize(name)} didn't open after clicking Create Pass.` };
}

// What the helper did on its last try, for the side panel and the page outline: no names, only the steps.
async function saveRun(goal, lane, result) {
  const notes = (result?.notes ?? []).slice(0, 12);
  await saveSettings({
    lastRun: {
      goal,
      lane,
      at: Date.now(),
      ok: !!result?.ok,
      ...(result?.reason ? { reason: result.reason, step: result.step, label: result.label } : {}),
      ...(result?.routes > 1 ? { route: result.route, routes: result.routes } : {}),
      notes,
    },
  });
}

// Automatically freezes one strictly scrubbed snapshot of the page (its DOM, names removed) plus a dry-run report
// whenever making or ending a pass fails, so the exact failure state can be looked at later without interrupting class.
// Only kept if the privacy check is clean. Always answers { captureId } when it kept one, or { captureNote } saying why
// not, so the pass history can say so. Never throws.
const CAPTURE_LIMIT = 6;
async function captureFailure(tab, { goal, lane, result }) {
  try {
    if (!tab?.id) return { captureNote: "No GoGuardian page was open to take a snapshot of." };
    const reason = result?.reason ?? (result ? "error" : "no-answer");
    const popups = await popupWindowIds();
    const isPopup = popups.has(tab.windowId);
    const trigger = `Auto-captured on ${goal} failure (${reason}${result?.step ? ` at step ${result.step}` : ""})`;
    let res = null;
    for (let attempt = 0; attempt < 2 && !res?.ok; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 700));
      res = await chrome.tabs.sendMessage(tab.id, { type: "capture-failure", isPopup, trigger }).catch(() => null);
    }
    if (!res?.ok || !res.frame) return { captureNote: "The page didn't answer the helper's snapshot request (it may need a reload)." };
    if (!res.frame.audit?.clean) return { captureNote: "A snapshot was taken but not kept: the privacy check couldn't confirm every name was removed." };
    const cap = {
      id: crypto.randomUUID(),
      at: Date.now(),
      goal,
      lane,
      reason,
      step: result?.step ?? null,
      label: result?.label ?? "",
      frame: res.frame,
    };
    const { failureCaptures = [] } = await loadSettings();
    await saveSettings({ failureCaptures: [cap, ...failureCaptures].slice(0, CAPTURE_LIMIT), lastFailureCapture: null });
    return { captureId: cap.id };
  } catch (err) {
    return { captureNote: `The snapshot couldn't be saved (${String(err?.message ?? err).slice(0, 120)}).` };
  }
}

// The other ways, for when "try the other way if this one gets stuck" is switched on.
const lanesToTry = (settings, lane) => (settings.fallback ? [lane, ...METHODS.map((m) => m.kind).filter((k) => k !== lane)] : [lane]);

// One go at sending `entry` through one way. Resolves { status: "sent" | "blocked-hard" | "later" | "unavailable" | "failed", ... }.
async function sendVia(entry, settings, lane) {
  const methods = pick(makeMethods(settings.macros), lane);
  if (!methods[lane]) return { status: "unavailable", why: `The helper hasn't been taught ${method(lane).name} yet. Switch to the other way.` };
  const found = await openMethod(methods);
  if (!found.tab && !found.opener) {
    const why = found.stale
      ? `Reload ${found.stale.name} so ${entry.label} can go.`
      : `Open ${found.taught.map((k) => method(k).where.split(",")[0]).join(" or ")} so ${entry.label} can go.`;
    return { status: "unavailable", why };
  }
  const { name, kind } = found;
  let tab = found.tab;
  if (found.opener) {
    const opened = await openCreateWindow(found.opener, name, { which: "make" });
    if (!opened.ok) return { status: "failed", why: opened.why, ...(await captureFailure(found.opener, { goal: "make", lane: kind, result: { reason: "window-not-opened" } })) };
    tab = opened.tab;
  }
  let result = await inTab(tab, { type: "make-pass", method: kind, student: entry.student, destination: entry.destination });
  // The Create Pass window may close itself once the pass is made, which cuts the reply off. A window that's
  // gone after no reply means it finished (a stuck step would have left it open).
  if (!result && kind === "create" && (await readyTab({ kind: "create" })).state === "closed") result = { ok: true };
  if (TRY_LATER.has(result?.reason)) return { status: "later" };
  await saveRun("make", kind, result);
  if (result?.reason === "blocked-hard") {
    return {
      status: "blocked-hard",
      blockers: result.blockers?.length ? result.blockers : ["Blocked by HallPass"],
      autoBlockers: result.autoBlockers ?? [],
      rejected: !!result.rejected,
    };
  }
  if (!result?.ok) {
    const capture = await captureFailure(tab, { goal: "make", lane: kind, result });
    // Only a clean "stuck" is safe to try another way after. No reply, or two matching students, is not.
    return { status: "failed", why: stuckText(result, name), retryable: result?.reason === "stuck", ...capture };
  }
  return {
    status: "sent",
    lane: kind,
    passStatus: result.passStatus === "waiting" ? "waiting" : "active",
    blockers: result.blockers ?? [],
    etaText: result.etaText ?? "",
  };
}

const sameStudentKey = (s) => `${s?.first ?? ""} ${s?.last ?? ""}`.trim().toLowerCase();

async function send(entry) {
  const settings = await loadSettings();
  // Normally only the chosen way is used. With the fallback switch on, a way that gets stuck (before anything
  // was made) hands over to the other one.
  const lane = chosenLane(settings);
  const outs = [];
  for (const kind of lanesToTry(settings, lane)) {
    const out = await sendVia(entry, settings, kind);
    if (out.status === "later") return;
    if (out.status === "blocked-hard") {
      const s = await loadSettings();
      const remaining = s.queue.filter((e) => e.id !== entry.id);
      const key = sameStudentKey(entry.student);
      const skipped = [
        {
          id: entry.id,
          student: entry.student,
          label: entry.label,
          destination: entry.destination,
          blockers: out.blockers,
          autoBlockers: out.autoBlockers ?? [],
          at: Date.now(),
        },
        ...(s.skippedPasses ?? []).filter((x) => sameStudentKey(x.student) !== key),
      ].slice(0, 12);
      await saveSettings({ queue: remaining, skippedPasses: skipped, queueProblem: "" });
      const why = out.blockers[0] || "Blocked by HallPass";
      await logHistory({ kind: "skipped", label: entry.label, destination: entry.destination, why: `HallPass wouldn't allow it: ${out.blockers.join("; ") || why}.${out.rejected ? " The helper rejected the request in HallPass." : ""}` });
      const nextNote = remaining[0] ? ` Sending ${remaining[0].label} next.` : "";
      notify("Skipped student", `${entry.label}: ${why}.${nextNote}`);
      return;
    }
    if (out.status === "sent") {
      const s = await loadSettings();
      const now = Date.now();
      const key = sameStudentKey(entry.student);
      const waiting = out.passStatus === "waiting";
      const passRecord = waiting
        ? {
            id: entry.id,
            student: entry.student,
            label: entry.label,
            destination: entry.destination,
            lane: out.lane,
            status: "waiting",
            startedAt: null,
            queuedInHallPassAt: now,
            blockerLabel: out.blockers?.[0] || "Destination room is at capacity",
            etaText: out.etaText || "",
          }
        : {
            id: entry.id,
            student: entry.student,
            label: entry.label,
            destination: entry.destination,
            lane: out.lane,
            status: "active",
            startedAt: now,
          };
      await saveSettings({
        queue: s.queue.filter((e) => e.id !== entry.id),
        skippedPasses: (s.skippedPasses ?? []).filter((x) => sameStudentKey(x.student) !== key),
        outPasses: [...s.outPasses, passRecord],
        queueProblem: "",
      });
      await logHistory({
        kind: waiting ? "waiting" : "made",
        label: entry.label,
        destination: entry.destination,
        ...(waiting ? { why: `${passRecord.blockerLabel}. The timer starts when HallPass makes it active.` } : {}),
      });
      if (waiting) {
        notify(
          "Waiting for room",
          `${entry.label} is in HallPass's waitline (${passRecord.blockerLabel}). The ${minutesFor(settings, passRecord)}-minute timer starts when active.`,
        );
      }
      return;
    }
    outs.push(out);
    if (out.status === "failed" && !out.retryable) break;
  }
  const failed = outs.find((o) => o.status === "failed");
  if (!failed) {
    // Nothing was tried (the page isn't open, say). Listed once per problem, not on every look.
    if (settings.queueProblem !== outs[0].why) {
      await logHistory({ kind: "not-made", label: entry.label, destination: entry.destination, why: outs[0].why, captureNote: "Nothing was tried, so there is no page snapshot." });
    }
    await saveSettings({ queueProblem: outs[0].why });
    return;
  }
  await logHistory({ kind: "not-made", label: entry.label, destination: entry.destination, why: failed.why, captureId: failed.captureId, captureNote: failed.captureNote });
  await saveSettings({ queuePaused: true, queueProblem: `${entry.label} wasn't sent. ${failed.why}` });
  notify("Queue paused", `${entry.label} wasn't sent. ${failed.why}`);
}

async function markFailed(pass, why) {
  const { outPasses } = await loadSettings();
  await saveSettings({ outPasses: outPasses.map((p) => (p.id === pass.id ? { ...p, endFailed: why } : p)) });
}

// One go at ending `pass` through one way. Resolves { status: "ended" | "later" | "unavailable" | "failed", why, reason }.
async function endVia(pass, settings, lane) {
  const methods = pick(endMethods(settings.macros), lane);
  if (!methods[lane]) {
    const need = Object.keys(endMethods(settings.macros)).length ? `It only knows how to end a pass the other way. Switch ways.` : "The helper doesn't know how to end a pass yet.";
    return { status: "unavailable", why: need, reason: "no-end-macro" };
  }
  const found = await openMethod(methods, END_ORDER);
  if (!found.tab && !found.opener) {
    const where = found.stale ? found.stale.name : found.taught.map((k) => method(k).where.split(",")[0]).join(" or ");
    return { status: "unavailable", why: found.stale ? `Reload ${where}.` : `Open ${where}.`, where, stale: !!found.stale, reason: "closed" };
  }
  const { name, kind } = found;
  let tab = found.tab;
  if (found.opener) {
    const opened = await openCreateWindow(found.opener, name, { which: "end", student: pass.student });
    if (!opened.ok) return { status: "failed", why: opened.why, ...(await captureFailure(found.opener, { goal: "end", lane: kind, result: { reason: "window-not-opened" } })) };
    tab = opened.tab;
  }
  let result = await inTab(tab, { type: "end-pass", method: kind, student: pass.student, destination: pass.destination });
  // The window may close itself once the pass is ended, which cuts the reply off.
  if (!result && kind === "create" && (await readyTab({ kind: "create" })).state === "closed") result = { ok: true };
  if (TRY_LATER.has(result?.reason)) return { status: "later", result };
  await saveRun("end", kind, result);
  if (!result?.ok) {
    // If ending got stuck because the teacher already ended the pass directly in HallPass, treat it as ended cleanly.
    if (kind === "hallpass" && result?.reason === "stuck" && tab?.id) {
      const check = await chrome.tabs
        .sendMessage(tab.id, { type: "read-passes", passes: [{ id: pass.id, student: pass.student }] })
        .catch(() => null);
      if (check?.ok && check.supported && !check.filtered && check.states?.[pass.id] === "missing") {
        return { status: "ended" };
      }
    }
    const capture = await captureFailure(tab, { goal: "end", lane: kind, result });
    return { status: "failed", why: stuckText(result, name), retryable: result?.reason === "stuck", result, ...capture };
  }
  return { status: "ended" };
}

// A surprise error inside the engine must not vanish: it's listed in the history, the queue pauses (so no one is
// sent twice) or the pass is marked not ended, and the notice says so.
async function sendSafely(entry) {
  try {
    await send(entry);
  } catch (err) {
    const why = `Something unexpected went wrong: ${String(err?.message ?? err).slice(0, 160)}. Check HallPass to see if ${entry.label} has a pass.`;
    await logHistory({ kind: "not-made", label: entry.label, destination: entry.destination, why, captureNote: "No snapshot: the helper itself hit an error." });
    await saveSettings({ queuePaused: true, queueProblem: why });
    notify("Queue paused", why);
  }
}

async function endPassSafely(id, opts = {}) {
  try {
    return await endPass(id, opts);
  } catch (err) {
    const pass = (await loadSettings()).outPasses.find((p) => p.id === id);
    const why = `Something unexpected went wrong: ${String(err?.message ?? err).slice(0, 160)}.`;
    if (pass) {
      await markFailed(pass, why);
      await logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why, captureNote: "No snapshot: the helper itself hit an error." });
      if (!opts.manual) notify("Pass not ended", `${pass.label}'s pass couldn't be ended. ${why}`);
    }
    return { ok: false, reason: "error" };
  }
}

// Ends a pass (or cancels a waiting pass) in HallPass. Time's up unless `manual` (the teacher pressed Back/Cancel).
async function endPass(id, { manual = false } = {}) {
  const settings = await loadSettings();
  const { outPasses } = settings;
  const pass = outPasses.find((p) => p.id === id);
  if (!pass) return { ok: true };
  const autoEndMinutes = minutesFor(settings, pass);

  // Cancelling a pass that is still in HallPass's "Waiting for Approval" queue uses Reject instead of End Pass.
  if (isWaitingPass(pass)) {
    const tab = await goGuardianTab({ kind: "hallpass" });
    if (!tab) {
      await logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why: "The HallPass website wasn't open, so the waiting pass couldn't be cancelled.", captureNote: "Nothing was tried, so there is no page snapshot." });
      return { ok: false, reason: "closed" };
    }
    const res = await inTab(tab, { type: "cancel-waiting", student: pass.student });
    if (TRY_LATER.has(res?.reason)) return res;
    if (res?.ok) {
      const latest = await loadSettings();
      await saveSettings({ outPasses: latest.outPasses.filter((p) => p.id !== id) });
      await logHistory({ kind: "cancelled", label: pass.label, destination: pass.destination, by: "back" });
      return { ok: true };
    }
    const capture = await captureFailure(tab, { goal: "end", lane: "hallpass", result: res ?? { reason: "no-answer" } });
    await logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why: `Couldn't cancel the waiting pass in HallPass${res?.reason ? ` (${res.reason})` : ""}. Use × in Out now to clear it if you already did it yourself.`, ...capture });
    return { ok: false, reason: res?.reason ?? "stuck" };
  }

  const lane = chosenLane(settings);
  const timesUp = `${pass.label}'s ${autoEndMinutes} minutes are up`;
  const outs = [];
  for (const kind of lanesToTry(settings, lane)) {
    const out = await endVia(pass, settings, kind);
    if (out.status === "later") return out.result;
    if (out.status === "ended") {
      const latest = await loadSettings();
      await saveSettings({ outPasses: latest.outPasses.filter((p) => p.id !== id) });
      await logHistory({
        kind: "ended",
        label: pass.label,
        destination: pass.destination,
        minutes: Math.round((Date.now() - pass.startedAt) / 60000),
        by: manual ? "back" : "time",
      });
      if (!manual) notify("Pass ended", `${pass.label}'s pass ended at ${autoEndMinutes} minutes.`);
      return { ok: true };
    }
    outs.push(out);
    if (out.status === "failed" && !out.retryable) break;
  }
  const failed = outs.find((o) => o.status === "failed");
  const why = (failed ?? outs[0]).why;
  await logHistory({
    kind: "not-ended",
    label: pass.label,
    destination: pass.destination,
    why: `${manual ? "You pressed Back." : `${autoEndMinutes} minutes were up.`} ${why}`,
    captureId: failed?.captureId,
    captureNote: failed ? failed.captureNote : "Nothing was tried, so there is no page snapshot.",
  });
  if (!failed) {
    // The page isn't there, or the helper wasn't taught this way: nothing was tried.
    if (!manual) {
      await markFailed(pass, why);
      const first = outs[0];
      notify(
        "Pass not ended",
        first.reason === "closed" ? `${timesUp}, but ${first.where} ${first.stale ? "needs a reload" : "isn't open"}. End it by hand.` : `${timesUp}. ${why}`,
      );
    }
    return { ok: false, reason: outs[0].reason };
  }
  await markFailed(pass, why);
  if (!manual) notify("Pass not ended", `${timesUp}, but the helper couldn't end it. ${why}`);
  return failed.result ?? { ok: false };
}

function notify(title, message) {
  chrome.notifications.create({ type: "basic", iconUrl: "icons/icon128.png", title, message });
}

// The steps for making and ending passes are built in. Written on install, on browser start and whenever this wakes.
installBuiltin();
chrome.runtime.onInstalled.addListener(installBuiltin);
chrome.runtime.onStartup.addListener(installBuiltin);
