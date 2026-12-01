// The engine: sends the next student in the teacher's queue to HallPass when a spot opens,
// and ends each pass once its time is up. Everything that clicks through HallPass runs here,
// one thing at a time, so the queue, the timers and the Back button never trip over each other.
import { loadSettings, saveSettings } from "./lib/storage.js";
import { addHistory, historyEntry } from "./lib/history.js";
import { capitalize, goGuardianTab, hostOf, isGoGuardianHost, siteName } from "./lib/tabs.js";
import { installBuiltin } from "./lib/builtin.js";
import { END_ORDER, METHODS, SEND_ORDER, chosenLane, endMethods, kindOfMacro, makeMethods, method, methodPlace, openerPlace } from "./lib/methods.js";
import { applyEdit, dueToEnd, endsAt, isWaitingPass, minutesFor, nextToSend, reconcilePasses } from "./lib/queue.js";

const WATCHED = ["queue", "queuePaused", "outPasses", "maxOut", "autoEndMinutes", "endMinutesByDestination", "macros"];

function setup() {
  // Older versions saved a "last stuck moment" capture; it's gone from the panel now, so drop what's left of it.
  chrome.storage.local.remove("lastFailureCapture");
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
  if (area === "local" && WATCHED.some((k) => k in changes)) sync();
});
// Opening or reloading HallPass may be what the queue was waiting for.
chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (info.status === "complete" && isGoGuardianHost(hostOf(tab.url))) sync();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  let work;
  if (msg?.type === "end-now") work = serial(() => endPassSafely(msg.id, { manual: true }));
  // The side panel asks for changes to the queue and the Out now list here, so they never collide with the helper's own saves.
  else if (msg?.type === "queue-edit") work = withStorage(() => editLists(msg.edit));
  else if (msg?.type === "hallpass-state-changed") {
    // Only the GoGuardian pages themselves send this.
    if (!sender.tab || !isGoGuardianHost(hostOf(sender.tab.url))) return false;
    sync();
    sendResponse({ ok: true });
    return false;
  } else return false;
  work.then(sendResponse, (err) => sendResponse({ ok: false, reason: String(err) }));
  return true;
});

// --- one thing at a time ---

// The queue and the Out now list are read, changed and written back as whole lists. Every change from here goes
// through this line, so two changes close together can't overwrite each other.
let storageChain = Promise.resolve();
const withStorage = (fn) => (storageChain = storageChain.catch(() => {}).then(fn));

// Adds a line to the pass history (what happened to a pass, and why when it didn't work). Never throws.
const logHistory = (fields) =>
  withStorage(async () => {
    const { passHistory = [] } = await loadSettings();
    await saveSettings({ passHistory: addHistory(passHistory, historyEntry(fields)) });
  }).catch(() => {});

async function editLists(edit) {
  const settings = await loadSettings();
  const { patch, error } = applyEdit(settings, edit);
  if (patch) await saveSettings(patch);
  // × on a pass: the teacher says it's already over in HallPass.
  const cleared = edit?.op === "clear-pass" && !error ? settings.outPasses.find((p) => p.id === edit.id) : null;
  if (cleared) {
    const active = !isWaitingPass(cleared);
    const { passHistory = [] } = await loadSettings();
    await saveSettings({
      passHistory: addHistory(passHistory, historyEntry({
        kind: active ? "ended" : "cancelled",
        label: cleared.label,
        destination: cleared.destination,
        ...(active ? { minutes: Math.round((Date.now() - cleared.startedAt) / 60000) } : {}),
        by: "hand",
      })),
    });
  }
  return { ok: !error, error };
}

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
  if (!tab) return s;
  const screen = await chrome.tabs
    .sendMessage(tab.id, {
      type: "read-passes",
      passes: s.outPasses.map(({ id, student }) => ({ id, student })),
    })
    .catch(() => null);
  if (!screen?.ok || !screen.supported) return s;
  // Worked out against the lists as they are right now, so a × pressed meanwhile isn't undone.
  const res = await withStorage(async () => {
    const latest = await loadSettings();
    const out = reconcilePasses(latest.outPasses, screen, { now: Date.now(), lane: chosenLane(latest) });
    if (out.changed) await saveSettings({ outPasses: out.outPasses });
    return out;
  });
  if (!res.changed) return s;
  for (const p of res.promoted) {
    const mins = minutesFor(s, p);
    notify("Pass active", `${p.label}'s pass is now active. ${mins}-minute timer started.`, `A pass is now active. ${mins}-minute timer started.`);
  }
  for (const p of res.cleared) {
    const what = isWaitingPass(p) ? "waiting pass was cleared" : "pass ended";
    notify("Pass cleared", `${p.label}'s ${what} in HallPass.`, `A ${what} in HallPass.`);
    logHistory(
      isWaitingPass(p)
        ? { kind: "cancelled", label: p.label, destination: p.destination, why: "It left HallPass's waiting line (rejected or cancelled in HallPass)." }
        : { kind: "ended", label: p.label, destination: p.destination, minutes: Math.round((Date.now() - p.startedAt) / 60000), by: "hand" },
    );
  }
  return loadSettings();
}

async function look() {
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
const TRY_LATER = new Set(["busy"]);

function stuckText(result, name) {
  switch (result?.reason) {
    case "ambiguous":
      return "More than one student or button in HallPass matches, so the helper can't tell which is meant.";
    case "stuck":
      return `Got stuck at step ${result.step} (${result.label})${result.routes > 1 ? `, even after trying the other ${result.routes - 1 === 1 ? "way" : "ways"}` : ""}. GoGuardian may have changed that page. Copy the page outline for Claude.`;
    case "not-taught":
    case "no-end-macro":
      return "The helper doesn't have steps for that. Update the helper, or copy the page outline for Claude.";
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

// The other ways, for when "try the other way if this one gets stuck" is switched on.
const lanesToTry = (settings, lane) => (settings.fallback ? [lane, ...METHODS.map((m) => m.kind).filter((k) => k !== lane)] : [lane]);

// One go at sending `entry` through one way. Resolves { status: "sent" | "blocked-hard" | "later" | "unavailable" | "failed", ... }.
async function sendVia(entry, settings, lane) {
  const methods = pick(makeMethods(settings.macros), lane);
  if (!methods[lane]) return { status: "unavailable", why: `The helper doesn't have steps for ${method(lane).name}. Switch to the other way, or update the helper.` };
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
    if (!opened.ok) return { status: "failed", why: opened.why };
    tab = opened.tab;
  }
  let result = await inTab(tab, { type: "make-pass", method: kind, student: entry.student, destination: entry.destination });
  // The Create Pass window may close itself once the pass is made, which cuts the reply off. A window that's
  // gone after no reply means it finished (a stuck step would have left it open).
  if (!result && kind === "create" && (await readyTab({ kind: "create" })).state === "closed") result = { ok: true };
  if (TRY_LATER.has(result?.reason)) return { status: "later" };
  if (!result) {
    // No answer at all: the page may have finished the pass and then redrawn. Sending again could make a second one.
    return {
      status: "failed",
      why: `${name} didn't answer, so ${entry.label} may or may not have a pass. Check HallPass. If they have one, take them out of the queue, then Resume.`,
      plain: "HallPass didn't answer, so a pass may or may not have been made. Check HallPass.",
      noAnswer: true,
      retryable: false,
    };
  }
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
    // Only a clean "stuck" is safe to try another way after. No reply, or two matching students, is not.
    return { status: "failed", why: stuckText(result, name), retryable: result?.reason === "stuck" };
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
      const remaining = await withStorage(async () => {
        const s = await loadSettings();
        const rest = s.queue.filter((e) => e.id !== entry.id);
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
        await saveSettings({ queue: rest, skippedPasses: skipped, queueProblem: "" });
        return rest;
      });
      const why = out.blockers[0] || "Blocked by HallPass";
      logHistory({ kind: "skipped", label: entry.label, destination: entry.destination, why: `HallPass wouldn't allow it: ${out.blockers.join("; ") || why}.${out.rejected ? " The helper rejected the request in HallPass." : ""}` });
      const nextNote = remaining[0] ? ` Sending ${remaining[0].label} next.` : "";
      notify("Skipped student", `${entry.label}: ${why}.${nextNote}`, `A student was skipped because HallPass blocked the pass.${remaining[0] ? " Sending the next one." : ""} Open the side panel for details.`);
      return;
    }
    if (out.status === "sent") {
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
      await withStorage(async () => {
        const s = await loadSettings();
        await saveSettings({
          queue: s.queue.filter((e) => e.id !== entry.id),
          skippedPasses: (s.skippedPasses ?? []).filter((x) => sameStudentKey(x.student) !== key),
          outPasses: [...s.outPasses, passRecord],
          queueProblem: "",
        });
      });
      logHistory({
        kind: waiting ? "waiting" : "made",
        label: entry.label,
        destination: entry.destination,
        ...(waiting ? { why: `${passRecord.blockerLabel}. The timer starts when HallPass makes it active.` } : {}),
      });
      if (waiting) {
        notify(
          "Waiting for room",
          `${entry.label} is in HallPass's waitline (${passRecord.blockerLabel}). The ${minutesFor(settings, passRecord)}-minute timer starts when active.`,
          `A pass is in HallPass's waitline. The ${minutesFor(settings, passRecord)}-minute timer starts when it's active.`,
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
    if (settings.queueProblem !== outs[0].why) logHistory({ kind: "not-made", label: entry.label, destination: entry.destination, why: outs[0].why });
    await saveSettings({ queueProblem: outs[0].why });
    return;
  }
  const note = failed.noAnswer ? failed.why : `${entry.label} wasn't sent. ${failed.why}`;
  await saveSettings({ queuePaused: true, queueProblem: note });
  logHistory({ kind: "not-made", label: entry.label, destination: entry.destination, why: failed.why });
  notify("Queue paused", note, failed.plain ?? `A student wasn't sent. ${failed.why}`);
}

const markFailed = (pass, why) =>
  withStorage(async () => {
    const { outPasses } = await loadSettings();
    await saveSettings({ outPasses: outPasses.map((p) => (p.id === pass.id ? { ...p, endFailed: why } : p)) });
  });

// One go at ending `pass` through one way. Resolves { status: "ended" | "later" | "unavailable" | "failed", why, reason }.
async function endVia(pass, settings, lane) {
  const methods = pick(endMethods(settings.macros), lane);
  if (!methods[lane]) {
    const need = Object.keys(endMethods(settings.macros)).length ? `It only has steps for ending a pass the other way. Switch ways.` : "The helper doesn't have steps for ending a pass. Update the helper.";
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
    if (!opened.ok) return { status: "failed", why: opened.why };
    tab = opened.tab;
  }
  let result = await inTab(tab, { type: "end-pass", method: kind, student: pass.student });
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
    return { status: "failed", why: stuckText(result, name), retryable: result?.reason === "stuck", result };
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
    await logHistory({ kind: "not-made", label: entry.label, destination: entry.destination, why });
    await saveSettings({ queuePaused: true, queueProblem: why });
    notify("Queue paused", why, "The helper hit an unexpected error and paused the queue. Open the side panel for details.");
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
      await logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why });
      if (!opts.manual) notify("Pass not ended", `${pass.label}'s pass couldn't be ended. ${why}`, `A pass couldn't be ended. ${why}`);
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
      logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why: "The HallPass website wasn't open, so the waiting pass couldn't be cancelled." });
      return { ok: false, reason: "closed" };
    }
    const res = await inTab(tab, { type: "cancel-waiting", student: pass.student });
    if (TRY_LATER.has(res?.reason)) return res;
    if (res?.ok) {
      await withStorage(async () => {
        const latest = await loadSettings();
        await saveSettings({ outPasses: latest.outPasses.filter((p) => p.id !== id) });
      });
      logHistory({ kind: "cancelled", label: pass.label, destination: pass.destination, by: "back" });
      return { ok: true };
    }
    logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why: `Couldn't cancel the waiting pass in HallPass${res?.reason ? ` (${res.reason})` : ""}. Use × in Out now to clear it if you already did it yourself.` });
    return { ok: false, reason: res?.reason ?? "stuck" };
  }

  const lane = chosenLane(settings);
  const timesUp = `${pass.label}'s ${autoEndMinutes} minutes are up`;
  const timesUpPlain = `A pass's ${autoEndMinutes} minutes are up`;
  const outs = [];
  for (const kind of lanesToTry(settings, lane)) {
    const out = await endVia(pass, settings, kind);
    if (out.status === "later") return out.result;
    if (out.status === "ended") {
      await withStorage(async () => {
        const latest = await loadSettings();
        await saveSettings({ outPasses: latest.outPasses.filter((p) => p.id !== id) });
      });
      logHistory({
        kind: "ended",
        label: pass.label,
        destination: pass.destination,
        minutes: Math.round((Date.now() - pass.startedAt) / 60000),
        by: manual ? "back" : "time",
      });
      if (!manual) notify("Pass ended", `${pass.label}'s pass ended at ${autoEndMinutes} minutes.`, `A pass ended at ${autoEndMinutes} minutes.`);
      return { ok: true };
    }
    outs.push(out);
    if (out.status === "failed" && !out.retryable) break;
  }
  const failed = outs.find((o) => o.status === "failed");
  const why = (failed ?? outs[0]).why;
  logHistory({ kind: "not-ended", label: pass.label, destination: pass.destination, why: `${manual ? "You pressed Back." : `${autoEndMinutes} minutes were up.`} ${why}` });
  if (!failed) {
    // The page isn't there, or the helper wasn't taught this way: nothing was tried.
    if (!manual) {
      await markFailed(pass, why);
      const first = outs[0];
      const closed = first.reason === "closed";
      notify(
        "Pass not ended",
        closed ? `${timesUp}, but ${first.where} ${first.stale ? "needs a reload" : "isn't open"}. End it by hand.` : `${timesUp}. ${why}`,
        closed ? `${timesUpPlain}, but ${first.where} ${first.stale ? "needs a reload" : "isn't open"}. End it by hand.` : `${timesUpPlain}. ${why}`,
      );
    }
    return { ok: false, reason: outs[0].reason };
  }
  await markFailed(pass, why);
  if (!manual) notify("Pass not ended", `${timesUp}, but the helper couldn't end it. ${why}`, `${timesUpPlain}, but the helper couldn't end it. ${why}`);
  return failed.result ?? { ok: false };
}

// Notices pop up on the teacher's screen, which may be on a projector, so by default they leave out student names.
// `plain` is the same notice without a name.
async function notify(title, message, plain) {
  const { hideNamesInNotifications } = await loadSettings();
  chrome.notifications.create({ type: "basic", iconUrl: "icons/icon128.png", title, message: hideNamesInNotifications ? plain : message });
}

// The steps for making and ending passes are built in. Written on install, on browser start and whenever this wakes.
installBuiltin();
chrome.runtime.onInstalled.addListener(installBuiltin);
chrome.runtime.onStartup.addListener(installBuiltin);
