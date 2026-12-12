# HallPass Helper

A Chrome extension that makes GoGuardian Hall Pass fair and steady for a classroom. It isn't made by or affiliated with GoGuardian.

All settings and student names stay in your own browser (`chrome.storage.local`). Nothing is sent anywhere.

## How it works

The helper does two things:

1. **Your queue, sent at a steady pace.** Type students into the queue in the side panel, in the order they asked. The helper makes each one's pass in HallPass, Create included, but only when fewer than your limit (1 by default) of your students are out. So HallPass's waitline never fills up with your whole room.
2. **Passes end on time.** Each pass the helper made is ended in HallPass after 7 minutes (you can change it), and the next student in the queue goes. You can also give a destination its own time, such as water at 3 minutes and the bathroom at 7: see "At school: setting it up" below.

The helper already knows HallPass's screens. The steps for making and ending a pass, both ways, are built in, so there is nothing to teach. If GoGuardian changes how its pages look, the built-in steps get updated in a new download.

**This is the tester version (0.6.10).** It doesn't follow one fixed recording click by click. It looks at the screen first, and it knows more than one way to do each job:

- **Look before clicking.** Before a step, the helper checks what's on screen. If the pass form is already open it doesn't click New Pass again. If the student is already picked, it doesn't pick again. If a leftover Pass Details panel is open, it closes it first.
- **Finds the student wherever they are.** The student's row is found by name, whether they're first, third or far down a long list (it scrolls if the list only draws what's on screen), and the helper only touches buttons inside the student's own row or pass box, never another student's.
- **Ending from the student's card first.** On HallPass's Home page each student under **Active passes** has their own card with an **End Pass** button on it. The helper clicks that one first (no pop-up, one click), found by the student's name and destination in that card, never another student's. If it isn't there, it falls back to the ways below.
- **Pass box open or closed.** Ending a pass has a way for "the pass box is already open" (click End Pass right there) a way for "it's closed" (click the student, then End Pass), and a way for the **Table view**, where each row shows the name as plain text and a **View** button (click that row's View, then End Pass; inside the Pass Details pop-up the helper treats the whole pop-up as that one student's, since the name is at the top and End Pass is near the bottom). It looks at the screen and picks. It never clicks the student's button when the box is already open, because that could close it again.
- **Pop-ups in the way.** If a step can't find its button, the helper closes any dialog in the way (its own Close, Cancel or Got it button, or Escape) and looks again. In the Create Pass window it never touches Close or Cancel, since that would close the window.
- **Tries the next way.** A way that gets stuck before the final button is tried once more from the top, then the next way is tried. After the final button (Submit, End Pass) it never clicks again, so a pass is never made or ended twice. A stuck run says which step.
- **Optional: the other lane.** Under **Make and end passes through** there's a switch, **If this way gets stuck before anything is made, try the other way**. It's off by default, so the helper never changes lanes unless you turn it on.
- **Last try.** Under the queue status, **Last try** says which way was used and what was skipped or closed. It's also in the page outline, so Claude can see it.
- **Show the helper around (Watch mode).** The card in the side panel. Pick **Watch me make a pass**, **Watch me end a pass** or **Just look around**, then click through HallPass and GoGuardian the way you normally do, in any tab or window. Press **Done** and check the steps it picked up (the student's name is hidden in that list; take out steps that were just exploring). **Save this way** adds it as one more way the helper can use. The more different ways you show it (box open, box closed, student lower in the list), the fewer surprises. While it's watching, nothing is sent or ended. The screens it sees are kept as a small map (common button words only; anything else is shown as "Xxxxx"). **Copy what the helper has learned** gives you that map and the ways it knows, names hidden, to paste into a chat. **Forget what I showed it** clears them; the built-in ways stay.

- **Queue.** Type a name and press Enter, or tap one of the names it suggests from your class lists. Names that aren't on your list are used as typed. Pick the destination first (it remembers the last one). **↑** moves someone up; **×** takes them out of line.
- **Pause / Resume.** Pause holds the line (passes that are out still end on time). If the helper can't make a pass, for example two students in HallPass have the same name, it pauses by itself and says why. Sort it out in HallPass, take that student out of the queue if needed, then **Resume**.
- **Out now.** Who's out, with a timer. **Back** ends the pass in HallPass right away and sends the next student. **×** only clears the row, for a pass you already ended in HallPass yourself. If a pass couldn't be ended on time, the row turns red and says why.
- **Built-in setup guide.** Your queue and who's out sit at the top of the side panel. Below them, a **Setup and help** section holds the make-and-end switch and lists which of GoGuardian's three pages (HallPass, the home screen, the Create Pass window) the helper can see, and walks you through the next step. It folds itself away once you're set up; tap it to open it again. It also says how to send Claude a page outline.
- **Two ways a pass is made, both built in.** (1) The HallPass website, campus.goguardian.com: the helper clicks **New Pass** and fills in the student and destination. (2) The GoGuardian home screen, teacher.goguardian.com/classrooms/active: the helper clicks **Create Pass**, a small window opens, the helper picks the site (two "Choose a site" steps, first the choice, then **Select**) and fills in the student and destination there. If that window is already open it uses it directly.
- **Pick one way at a time.** A switch under the status line, **Make and end passes through**, chooses HallPass website or Home screen → Create Pass window. The helper uses only that way, for making and ending, and never switches by itself. If the chosen way's page isn't open, it says so plainly and waits. Chrome may block a window the helper opens; if the queue pauses saying the window didn't open, click Create Pass yourself once and Resume.
- **Ending passes has the same two ways.** On the HallPass website, the helper ends a pass by clicking **End Pass** in the student's pass box, opening the box first (a click on the student's button) only if it's closed. From the home screen, the helper clicks the student's button, then **End Pass** and **Close** in the small window. When time is up or you press Back, the helper ends the pass the way the switch says.
- **Destinations.** Bathroom, water and the rest are chosen by name from your Settings list, the same way you'd pick them in HallPass.
- **HallPass has to stay open.** The helper works in your open HallPass tab. While it makes or ends a pass, it brings that tab forward for a moment and then switches back. To keep that out of sight (say, on a projector), give HallPass its own Chrome window.
- **Testing & Diagnostics drawer (collapsed by default).** All testing and teaching tools live in one collapsible drawer at the bottom of the side panel so day-to-day teaching stays uncluttered:
  - **Record GoGuardian session (name-free).** Click **Record GoGuardian session**, use GoGuardian normally for a minute or two (including any tricky situations), then click **Stop & review bundle**. Every screen change is captured locally with scripts, avatars, hidden nodes, URLs, emails, and real names stripped into synthetic placeholders (`Student Alpha`, `Demo Alpha`). One unified **Privacy Audit** lists every single kept UI word across all frames before you preview, trim, or download a single `.json` bundle.
  - **Pass history, with a page snapshot for every failure.** Under **Out now**, **Pass history** lists what happened to each pass, newest first: made, ended (by the timer, by Back, or by you in HallPass), waiting in HallPass's line, skipped by HallPass, and the ones that didn't work. A problem is marked ✗ in red with the helper's own explanation. Whenever making or ending a pass fails, in any way (the helper got stuck, HallPass never answered, the Create Pass window didn't open, the helper itself hit an error), it also saves a snapshot of the page itself (its structure, with every student, staff and school name removed) and attaches it to that row: **Preview** opens it, **Download** saves it as a file. If a snapshot can't be kept, the row says why (the page didn't answer, or the privacy check wasn't clean). The last 6 snapshots are kept. **Problems only** hides the ones that worked; **Clear history** (press twice) empties the list.
  - **Automatic stuck-moment capture.** Whenever the helper actually gets stuck or hits an ambiguous step during class, it automatically freezes one strictly scrubbed snapshot + dry-run report (`Last stuck moment`) so you can review and download it after class without interrupting your lesson.
  - **More tools.** Single-page scrubbed DOM snapshot, read-only dry-run self-check, page outline, and Watch mode remain neatly tucked under **More tools**.

## At school: setting it up

1. **Get the files:** to try the tester version, download <https://github.com/andRinker/rinker-hallpass-helper/archive/refs/heads/tester.zip>. (The normal version is on the repo's front page under **Code → Download ZIP**.) The header at the top of the side panel says which one you have: "0.6.10 tester" or "stable". You can do this at school, or at home and then email or Drive the .zip to your school account. There's no student data in it.
2. **Unzip it:** right-click the .zip and choose **Extract All**. Chrome can't load an extension from inside a .zip.
3. **Load it:** go to `chrome://extensions`, turn on **Developer mode** (top right), and click **Load unpacked**. Open the extracted folder and keep going until you reach the folder named **`hallpass-helper`**: the one with `manifest.json` directly inside it. Choose that folder.
   - On Windows the path usually looks like `Downloads\rinker-hallpass-helper-tester\rinker-hallpass-helper-tester\hallpass-helper` (the middle part is the name of the branch you downloaded, such as `tester` or `stable`).
   - If Chrome says **"Manifest file is missing or unreadable"**, you chose a folder above `hallpass-helper`. Go one level deeper.
4. Pin the extension, click its icon to open the side panel, and click **Settings**. Fill in:
   - your school, name, room and destinations, exactly as HallPass shows them
   - how many of your students can be out at once (1) and when passes end (7 minutes)
   - optionally, a different end time for a destination (for example water shorter than the bathroom). Boxes appear under the end time for each destination you listed; leave a box empty and that destination uses the usual time
   - your class lists, so names are suggested as you type (optional)
5. Under the status line, set **Make and end passes through** to the way you use HallPass: the website, or the home screen with the Create Pass window.
6. Type a student into the queue and watch the helper make the pass.
7. Stuck somewhere? Open **Testing & Diagnostics** at the bottom of the side panel to review and download the auto-captured **Last stuck moment** (names hidden), or record a short **GoGuardian session** bundle.
Updating later: remove the old HallPass Helper card in `chrome://extensions`, then use **Load unpacked** on the new download's `hallpass-helper` folder. (Or replace the folder and click the reload arrow.) Reload any open GoGuardian tabs afterward.

## Not built yet

- **Telling a pass that's waiting in HallPass's own line from one that's out.** The 7 minutes start when the helper clicks Create. That needs a scrubbed capture of HallPass's waiting screen first.
- **Noticing passes you end in HallPass by hand.** Use **Back** in the side panel instead, or **×** afterward, so the next student goes.

## Development

Plain JavaScript, no build step.

```sh
cd hallpass-helper
npm test                                      # logic tests (Node)
npm install                                   # once, for the browser test
npm run test:e2e                              # loads the extension in Chromium against mock & real scrubbed fixtures
npm run test:snapshot -- path/to/snap.html    # loads an exported single scrubbed snapshot in Chromium and runs dry-run check
npm run test:bundle -- path/to/bundle.json    # replays every frame of an exported scrubbed session/failure bundle in Chromium
```

`e2e/run.mjs` serves the mock page at `hallpass.goguardian.com` (and at `teacher.goguardian.com` as a stand-in home screen), then:
- checks the built-in steps install on their own, with a way for an open pass box and a closed one
- queues four students and checks only one is in HallPass at a time
- clicks Back, and fast-forwards a pass past 7 minutes, checking the next student goes each time
- checks each destination's own end time, and that the pass history lists passes that worked and every kind of failure (stuck, no answer, no snapshot possible, an unexpected error, a pass that can't be ended) with its reason and snapshot
- checks a same-name student pauses the queue, and that Pause and Resume work
- checks passes go to the HallPass tab with the home screen in front
- page states: student third in the list, pass box already open (and another student's too), another student's box open and theirs closed, a pop-up in the way, a way that gets stuck and the next way that finishes, a long list that has to be scrolled, a form that's already open
- Watch mode: shows the helper one way of ending a pass, checks the review, that no names are saved, that the new way works for another student, and that "copy what it learned" has no names
- switches to the home screen → pop-up way and checks passes are made in the pop-up, not in the main HallPass tab, then switches back
- checks that the outline has no names
- runs the read-only self-check (dry run) and verifies selector matching with zero side effects and zero leaked names
- captures a single scrubbed DOM snapshot, checks the word audit and stripped scripts/avatars/hidden PII, and round-trips it in Chromium
- runs the multi-frame Flight Recorder, verifies clean unified privacy audit and per-frame removal, runs regression checks on `e2e/fixtures/campus-home-empty.html`, and verifies automatic failure capture when a step gets stuck

Set `E2E_SHOTS=/some/dir` to save screenshots.

| File | What it does |
|---|---|
| `lib/names.js` | Reads pasted rosters, makes short student labels, searches names |
| `lib/queue.js` | The queue: name suggestions, who goes next, which passes are due to end |
| `lib/storage.js` | Saved settings and their defaults |
| `lib/tabs.js` | Finds the GoGuardian tab to work in (HallPass, the home screen or the Create Pass window) |
| `lib/bundle.js` | Multi-frame session bundle state, deduplication, frame caps, unified privacy audit, and JSON export |
| `content/core.js` | Plain-data helpers: guessing step roles, removing names, matching names, the outline's name filter |
| `content/scrub.js` | Strict allowlist scrubber, shared-session synthetic naming (`Student Alpha`/`Demo Alpha`), and zero-leak verifier |
| `content/describe.js` | Describes an element so it can be found again after HallPass redraws |
| `content/watch.js` | Watch mode, on the page: writes down clicks, what showed up after each, and which screens it saw |
| `content/replay.js` | Runs the ways for a job: looks at the screen, skips what's done, clears pop-ups, tries the next way |
| `content/outline.js` | The name-free page outline |
| `content/snapshot.js` | Allowlist-scrubbed standalone HTML snapshot exporter with local privacy audit and screen fingerprinting |
| `content/diagnose.js` | Read-only dry-run self-check (evaluates selectors, open dialogs, alerts, filters, view mode, and status words without clicking) |
| `content/recorder.js` | Read-only multi-frame Flight Recorder that captures scrubbed frames whenever GoGuardian's visible screen changes |
| `content/hallpass.js` | Answers the side panel and background inside HallPass or the home screen |
| `background.js` | Sends the next student when a spot opens, ends passes on time, coordinates Flight Recorder, and auto-captures scrubbed failure snapshots |
| `lib/methods.js` | The two ways a pass is made, their directions, and which one the switch picked |
| `lib/builtin.js` | The built-in steps for making and ending a pass, both ways (with what each screen looks like); installed on startup together with anything learned |
| `lib/watch.js` | Watch mode logic: gathering, turning a demonstration into a way, folding it into what's known, the screen map, the report |
| `lib/guide.js` | Works out the setup guide: which pages are seen and what to do next |
| `sidepanel/` | Side panel: queue, way-to-make-passes switch, Out now, and collapsible Testing & Diagnostics drawer (`tools.js`, `watch.js`) |
| `options/` | Settings page |
