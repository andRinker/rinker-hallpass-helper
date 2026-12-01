// Pass history: every pass the helper made or ended, newest first, with its explanation when it didn't work.
import { describeEntry } from "../lib/history.js";
import { saveSettings } from "../lib/storage.js";
import { $, h } from "./shared.js";
import { downloadCapture, previewCapture } from "./tools.js";

let getSettings = () => ({});
let sure = false;

const clock = (at) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const day = (at) => (new Date(at).toDateString() === new Date().toDateString() ? "" : `${new Date(at).toLocaleDateString([], { month: "short", day: "numeric" })}, `);

export function initHistory(settingsGetter) {
  getSettings = settingsGetter;
  $("historyProblems").addEventListener("change", renderHistory);
  $("clearHistory").addEventListener("click", async () => {
    // Two presses, so it can't happen by accident.
    if (!sure) {
      sure = true;
      $("clearHistory").textContent = "Press again to clear";
      setTimeout(() => {
        sure = false;
        $("clearHistory").textContent = "Clear history";
      }, 4000);
      return;
    }
    sure = false;
    $("clearHistory").textContent = "Clear history";
    await saveSettings({ passHistory: [] });
  });
}

// Failed rows say whether the helper kept a name-free picture of the page (the DOM) when it got stuck.
function snapshotLine(e, captures) {
  if (e.ok || (!e.captureId && !e.captureNote)) return null;
  const cap = e.captureId ? captures.find((c) => c.id === e.captureId) : null;
  if (!cap) {
    const note = e.captureNote ?? "That page snapshot was replaced by newer ones (the helper keeps the last few).";
    return h("span", { class: "muted why" }, `No page snapshot: ${note}`);
  }
  return h(
    "span",
    { class: "snap" },
    h("span", { class: "muted why" }, "Page snapshot kept (names removed)."),
    h("button", { class: "link", type: "button", onclick: () => previewCapture(cap) }, "Preview"),
    h("button", { class: "link", type: "button", onclick: () => downloadCapture(cap) }, "Download"),
  );
}

export function renderHistory() {
  const { passHistory = [], failureCaptures = [] } = getSettings();
  const problemsOnly = $("historyProblems").checked;
  const shown = passHistory.filter((e) => !problemsOnly || !e.ok);
  const problems = passHistory.filter((e) => !e.ok).length;
  $("historySummary").textContent = passHistory.length
    ? `Pass history (${passHistory.length}${problems ? `, ${problems} problem${problems === 1 ? "" : "s"}` : ""})`
    : "Pass history";
  $("historyEmpty").hidden = shown.length > 0;
  $("historyEmpty").textContent = passHistory.length
    ? "No problems in the history."
    : "Each pass the helper makes or ends is listed here, with what went wrong when it didn't work.";
  $("historyList").replaceChildren(
    ...shown.map((e) => {
      const { headline, why } = describeEntry(e);
      return h(
        "li",
        { class: `history-row${e.ok ? "" : " bad"}` },
        h("span", { class: "when" }, `${day(e.at)}${clock(e.at)}`),
        h(
          "div",
          { class: "what" },
          h("strong", {}, e.label || "A student", e.destination ? ` · ${e.destination}` : ""),
          h("span", { class: e.ok ? "" : "problem" }, `${e.ok ? "✓" : "✗"} ${headline}`),
          why ? h("span", { class: "muted why" }, why) : null,
          snapshotLine(e, failureCaptures),
        ),
      );
    }),
  );
}
