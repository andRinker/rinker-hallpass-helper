import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRoster } from "../lib/names.js";
import { alreadyListed, destinationKey, dueToEnd, endsAt, isWaitingPass, minutesFor, nextToSend, queueEntry, reconcilePasses, studentFromText, suggestions } from "../lib/queue.js";

const roster = parseRoster("Jordan Miller\nJordan Martinez\nAva Lee\nSam Cho");
const entry = (first, last) => queueEntry({ student: { first, last }, destination: "Bathroom" });

test("suggestions show nothing until something is typed, then matching students with short labels", () => {
  assert.deepEqual(suggestions(roster, ""), []);
  assert.deepEqual(
    suggestions(roster, "jor").map((s) => s.label),
    ["Jordan Ma.", "Jordan Mi."],
  );
  assert.deepEqual(suggestions(roster, "lee")[0].student, { first: "Ava", last: "Lee" });
});

test("studentFromText takes the one roster match, or the name as typed", () => {
  assert.deepEqual(studentFromText(roster, "ava"), { ok: true, student: { first: "Ava", last: "Lee" }, label: "Ava L." });
  assert.deepEqual(studentFromText(roster, "jordan"), { ok: false, reason: "several", count: 2 });
  assert.deepEqual(studentFromText(roster, "  Priya   Shah "), {
    ok: true,
    student: { first: "Priya", last: "Shah" },
    label: "Priya Shah",
  });
  assert.deepEqual(studentFromText(roster, "Shah, Priya").student, { first: "Priya", last: "Shah" });
  assert.deepEqual(studentFromText([], "Leo").student, { first: "Leo", last: "" });
  assert.deepEqual(studentFromText(roster, "  "), { ok: false, reason: "empty" });
});

test("alreadyListed catches the same student waiting or out", () => {
  const queue = [entry("Ava", "Lee")];
  const outPasses = [{ ...entry("Sam", "Cho"), startedAt: 0 }];
  assert.equal(alreadyListed({ queue, outPasses }, { first: "ava", last: "LEE" }), "queue");
  assert.equal(alreadyListed({ queue, outPasses }, { first: "Sam", last: "Cho" }), "out");
  assert.equal(alreadyListed({ queue, outPasses }, { first: "Jordan", last: "Miller" }), null);
});

test("nextToSend waits for a spot, and sends nobody while paused", () => {
  const queue = [entry("Ava", "Lee"), entry("Sam", "Cho")];
  const out = [{ ...entry("Jordan", "Miller"), startedAt: 0 }];
  assert.equal(nextToSend({ queue, outPasses: [], maxOut: 1 }), queue[0]);
  assert.equal(nextToSend({ queue, outPasses: out, maxOut: 1 }), null);
  assert.equal(nextToSend({ queue, outPasses: out, maxOut: 2 }), queue[0]);
  assert.equal(nextToSend({ queue, outPasses: [], maxOut: 1, queuePaused: true }), null);
  assert.equal(nextToSend({ queue: [], outPasses: [], maxOut: 1 }), null);
  assert.equal(nextToSend({ queue, outPasses: [], maxOut: 0 }), queue[0], "a cap below 1 still lets one go");
});

test("dueToEnd finds passes whose minutes are up, skipping failed and waiting passes", () => {
  const now = 20 * 60000;
  const outPasses = [
    { id: "a", startedAt: now - 7 * 60000 },
    { id: "b", startedAt: now - 6 * 60000 },
    { id: "c", startedAt: now - 30 * 60000, endFailed: "HallPass wasn't open." },
    { id: "w", status: "waiting", startedAt: null, queuedInHallPassAt: now - 25 * 60000 },
  ];
  assert.equal(isWaitingPass(outPasses[3]), true);
  assert.equal(endsAt(outPasses[3], 7), Infinity);
  assert.deepEqual(
    dueToEnd({ outPasses, autoEndMinutes: 7 }, now).map((p) => p.id),
    ["a"],
  );
  assert.deepEqual(
    dueToEnd({ outPasses, autoEndMinutes: 5 }, now).map((p) => p.id),
    ["a", "b"],
  );
});

test("reconcilePasses promotes waiting passes to active and clears manually ended passes safely", () => {
  const now = 100000;
  const waiting = { id: "w1", status: "waiting", startedAt: null, queuedInHallPassAt: now - 30000, lane: "hallpass", blockerLabel: "Destination room is at capacity", etaText: "< 5m" };
  const activeOld = { id: "a1", status: "active", startedAt: now - 30000, lane: "hallpass" };
  const activeFresh = { id: "a2", status: "active", startedAt: now - 3000, lane: "hallpass" };
  const popupPass = { id: "p1", status: "active", startedAt: now - 30000, lane: "create" };

  // Promote waiting -> active. A pass that looks missing is only noted on the first look, not cleared.
  const missing = { w1: "active", a1: "missing", a2: "missing", p1: "missing" };
  const first = reconcilePasses(
    [waiting, activeOld, activeFresh, popupPass],
    { supported: true, filtered: false, requestsCollapsed: false, states: missing },
    { now, graceMs: 12000, lane: "hallpass" },
  );
  assert.equal(first.changed, true);
  assert.deepEqual(first.promoted.map((p) => p.id), ["w1"]);
  assert.equal(first.promoted[0].status, "active");
  assert.equal(first.promoted[0].startedAt, now);
  assert.deepEqual(first.cleared, [], "one missing look never clears a pass");
  assert.deepEqual(first.outPasses.map((p) => p.id), ["w1", "a1", "a2", "p1"]);
  assert.equal(first.outPasses.find((p) => p.id === "a1").missingSince, now);
  assert.equal(first.outPasses.find((p) => p.id === "a2").missingSince, undefined, "fresh pass: still in its grace time");
  assert.equal(first.outPasses.find((p) => p.id === "p1").missingSince, undefined, "pop-up lane passes are never judged here");

  // A second look straight away (too close) still doesn't clear it.
  const tooSoon = reconcilePasses(first.outPasses, { supported: true, states: { a1: "missing" } }, { now: now + 5000 });
  assert.deepEqual(tooSoon.cleared, []);
  assert.equal(tooSoon.changed, false);

  // Missing again 20 s or more after the first look: now it is cleared.
  const second = reconcilePasses(first.outPasses, { supported: true, states: { a1: "missing" } }, { now: now + 25000 });
  assert.deepEqual(second.cleared.map((p) => p.id), ["a1"]);
  assert.deepEqual(second.outPasses.map((p) => p.id), ["w1", "a2", "p1"]);

  // Seen again in between: the earlier "missing" is forgotten, so a later single miss starts over.
  const seenAgain = reconcilePasses(first.outPasses, { supported: true, states: { a1: "active" } }, { now: now + 10000 });
  assert.equal(seenAgain.changed, true);
  assert.equal(seenAgain.outPasses.find((p) => p.id === "a1").missingSince, undefined);
  const lateMiss = reconcilePasses(seenAgain.outPasses, { supported: true, states: { a1: "missing" } }, { now: now + 40000 });
  assert.deepEqual(lateMiss.cleared, []);

  // A look that couldn't read the page (asleep, other page, busy) also forgets the earlier miss.
  const unreadable = reconcilePasses(first.outPasses, { supported: false }, { now: now + 10000 });
  assert.equal(unreadable.outPasses.find((p) => p.id === "a1").missingSince, undefined);
  const afterUnreadable = reconcilePasses(unreadable.outPasses, { supported: true, states: { a1: "missing" } }, { now: now + 40000 });
  assert.deepEqual(afterUnreadable.cleared, []);

  // Waiting passes get the same two-look check.
  const waitMiss = reconcilePasses([waiting], { supported: true, requestsCollapsed: false, states: { w1: "missing" } }, { now });
  assert.deepEqual(waitMiss.cleared, []);
  const waitGone = reconcilePasses(waitMiss.outPasses, { supported: true, requestsCollapsed: false, states: { w1: "missing" } }, { now: now + 21000 });
  assert.deepEqual(waitGone.cleared.map((p) => p.id), ["w1"]);

  // Never clear anything when page is filtered or unsupported.
  const filteredRes = reconcilePasses(
    [activeOld],
    { supported: true, filtered: true, requestsCollapsed: false, states: { a1: "missing" } },
    { now },
  );
  assert.equal(filteredRes.changed, false);

  // Never clear a waiting pass when "Show requests" collapsed the requests section.
  const collapsedRes = reconcilePasses(
    [waiting],
    { supported: true, filtered: false, requestsCollapsed: true, states: { w1: "missing" } },
    { now },
  );
  assert.equal(collapsedRes.changed, false);
});

test("Hallway page: only a row saying Ended counts as gone; a student not listed there proves nothing", () => {
  const now = 100000;
  const pass = { id: "a1", status: "active", startedAt: now - 60000, lane: "hallpass" };
  const look = (state, at) => reconcilePasses(at.passes, { supported: true, page: "hallway", states: { a1: state } }, { now: at.now });

  // "unknown" (not in the building list) never starts the clock, however often it happens.
  let res = look("unknown", { passes: [pass], now });
  assert.equal(res.changed, false);
  res = look("unknown", { passes: res.outPasses, now: now + 60000 });
  assert.deepEqual(res.cleared, []);

  // "ended" is the positive signal, and still needs two looks 20 s apart.
  const first = look("ended", { passes: [pass], now });
  assert.deepEqual(first.cleared, []);
  assert.equal(first.outPasses[0].missingSince, now);
  // An "unknown" look in between (e.g. the table was filtered or paged) forgets it.
  const between = look("unknown", { passes: first.outPasses, now: now + 10000 });
  assert.equal(between.outPasses[0].missingSince, undefined);
  const again = look("ended", { passes: between.outPasses, now: now + 40000 });
  assert.deepEqual(again.cleared, []);
  const done = look("ended", { passes: again.outPasses, now: now + 70000 });
  assert.deepEqual(done.cleared.map((p) => p.id), ["a1"]);

  // Seen Active on the Hallway page keeps it and forgets an earlier "ended".
  const seen = look("active", { passes: first.outPasses, now: now + 30000 });
  assert.deepEqual(seen.cleared, []);
  assert.equal(seen.outPasses[0].missingSince, undefined);
});

test("each destination can have its own end time; others use the usual time", () => {
  const settings = { autoEndMinutes: 7, endMinutesByDestination: { water: 3, "6th grade bathroom": 10 } };
  assert.equal(destinationKey("  Water "), "water");
  assert.equal(minutesFor(settings, { destination: "Water" }), 3);
  assert.equal(minutesFor(settings, { destination: "6th Grade Bathroom" }), 10);
  assert.equal(minutesFor(settings, { destination: "Nurse" }), 7, "no own time: the usual time");
  assert.equal(minutesFor(settings, { destination: "" }), 7);
  assert.equal(minutesFor({ autoEndMinutes: 5 }, { destination: "Water" }), 5, "nothing set at all");
  assert.equal(minutesFor({ autoEndMinutes: 5, endMinutesByDestination: { water: 0 } }, { destination: "Water" }), 5);

  const now = 20 * 60000;
  const outPasses = [
    { id: "water", destination: "Water", startedAt: now - 4 * 60000 },
    { id: "bath", destination: "6th Grade Bathroom", startedAt: now - 8 * 60000 },
    { id: "nurse", destination: "Nurse", startedAt: now - 8 * 60000 },
  ];
  assert.deepEqual(
    dueToEnd({ outPasses, ...settings }, now).map((p) => p.id),
    ["water", "nurse"],
    "water is up at 3, nurse at 7, the bathroom isn't up until 10",
  );
});
