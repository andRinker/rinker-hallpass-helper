// Runs inside HallPass and GoGuardian's home screen and answers the side panel and background.
// The steps for HallPass are built in (lib/builtin.js) and replayed (replay.js), so nothing
// here hard-codes HallPass's page layout. Deciding who to send and when lives in background.js.
(() => {
  const HPH = globalThis.HallPassHelper;

  const getMacros = async () => (await chrome.storage.local.get({ macros: {} })).macros;

  const handlers = {
    ping: async () => ({ ok: true }),
    // Makes the pass all the way through the final button.
    "make-pass": async ({ student, destination, method }) => {
      const { create, make } = await getMacros();
      const macro = method ? make?.[method] : create;
      if (!macro) return { ok: false, reason: "not-taught" };
      return HPH.runMacro(macro, { student, destination });
    },
    // Clicks the button on the GoGuardian home screen that opens the Create Pass window.
    "run-opener": async ({ which, student }) => {
      const { create, make, end, endVia } = await getMacros();
      const opener = (which === "end" ? (endVia?.create ?? end) : (make?.create ?? create))?.opener;
      if (!opener) return { ok: false, reason: "not-taught" };
      return HPH.runMacro(opener, { student });
    },
    "end-pass": async ({ student, method }) => {
      const { end, endVia } = await getMacros();
      const macro = method ? endVia?.[method] : end;
      if (!macro) return { ok: false, reason: "no-end-macro" };
      return HPH.runMacro(macro, { student });
    },
    outline: async () => {
      const s = await chrome.storage.local.get({
        school: "",
        teacherName: "",
        origin: "",
        destinations: [],
        roster: [],
        macros: {},
      });
      const keep = [s.school, s.teacherName, s.origin, ...s.destinations];
      return { ok: true, text: HPH.pageOutline({ keep, roster: s.roster, macros: s.macros }) };
    },
  };

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    const handler = handlers[msg?.type];
    if (!handler) return false;
    handler(msg).then(sendResponse, (err) => sendResponse({ ok: false, reason: String(err) }));
    return true;
  });
})();
