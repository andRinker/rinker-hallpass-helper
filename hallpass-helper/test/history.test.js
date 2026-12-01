import test from "node:test";
import assert from "node:assert/strict";
import { HISTORY_LIMIT, addHistory, describeEntry, historyEntry } from "../lib/history.js";

test("history entries say whether they worked and keep the reason when they didn't", () => {
  const ok = historyEntry({ kind: "ended", label: "Ava L.", destination: "Library", minutes: 7, by: "time" }, 1000);
  assert.equal(ok.ok, true);
  assert.deepEqual(describeEntry(ok), { headline: "Pass ended (time was up, 7 min)", why: "" });
  const bad = historyEntry({ kind: "not-ended", label: "Ava L.", why: "HallPass wasn't open." }, 2000);
  assert.equal(bad.ok, false);
  assert.deepEqual(describeEntry(bad), { headline: "Pass not ended", why: "HallPass wasn't open." });
  assert.equal(historyEntry({ kind: "skipped", why: "Daily limit" }).ok, false);
  assert.equal(historyEntry({ kind: "made" }).ok, true);
});

test("history is newest first and capped", () => {
  let h = [];
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = addHistory(h, historyEntry({ kind: "made", label: `S${i}` }, i));
  assert.equal(h.length, HISTORY_LIMIT);
  assert.equal(h[0].label, `S${HISTORY_LIMIT + 4}`);
});
