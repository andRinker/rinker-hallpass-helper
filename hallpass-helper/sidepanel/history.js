// Pass history: every pass the helper made or ended, newest first, with its explanation when it didn't work.
import { describeEntry } from "../lib/history.js";
import { $, editLists, h } from "./shared.js";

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
    await editLists({ op: "clear-history" });
  });
}

export function renderHistory() {
  const { passHistory = [] } = getSettings();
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
        ),
      );
    }),
  );
}
