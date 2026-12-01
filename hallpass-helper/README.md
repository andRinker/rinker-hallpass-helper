# HallPass Helper

A Chrome extension that makes GoGuardian Hall Pass fair and steady for a classroom. It isn't made by or affiliated with GoGuardian.

All settings and student names stay in your own browser (`chrome.storage.local`). Nothing is sent anywhere.

## How it works

The helper does two things:

1. **Your queue, sent at a steady pace.** Type students into the queue in the side panel, in the order they asked. The helper makes each one's pass in HallPass, Create included, but only when fewer than your limit (1 by default) of your students are out. So HallPass's waitline never fills up with your whole room.
2. **Passes end on time.** Each pass the helper made is ended in HallPass after 7 minutes (you can change it), and the next student in the queue goes. You can also give a destination its own time, such as water at 3 minutes and the bathroom at 7: see "At school: setting it up" below.

The helper already knows HallPass's screens. The steps for making and ending a pass, both ways, are built in, so there is nothing to teach. If GoGuardian changes how its pages look, the built-in steps get updated in a new download.

**Version 0.5.6.** The helper doesn't follow one fixed recording click by click. It looks at the screen first, and it knows more than one way to do each job:

- **Looks at the screen before clicking.** Before a step, the helper checks what's showing. If the pass form is already open it doesn't click New Pass again; if the student is already picked it doesn't pick again; a leftover Pass Details panel is closed first. The student's row is found by name wherever it is in the list (it scrolls a long list), and the helper only touches buttons inside that student's own row or pass box.
- **More than one way to do each job.** Ending a pass on the HallPass site has a way for "the pass box is already open" (click End Pass right there) a way for "it's closed" (click the student, then End Pass), and a way for the **Table view**, where each row shows the name as plain text and a **View** button (click that row's View, then End Pass; inside the Pass Details pop-up the helper treats the whole pop-up as that one student's, since the name is at the top and End Pass is near the bottom). The helper picks by looking at the screen. If a way gets stuck before its last button, it closes any pop-up in the way (its own Close, Cancel or Got it, or Escape), tries again once, then tries the next way. After the last button (Submit, End Pass) it never clicks again, so a pass is never made or ended twice. A stuck run says which step.
- **Optional: the other lane.** Under **Make and end passes through** there's a switch, **If this way gets stuck before anything is made, try the other way**. It's off by default, so the helper never changes lanes unless you turn it on.
- **Last try.** Under the queue status, **Last try** says which way was used and what was skipped or closed. It's also in the page outline, so Claude can see it.
- **Students HallPass won't allow today.** If HallPass says a student can't have a pass (such as having used all their passes today), the helper rejects that request in HallPass, skips the student, and sends the next one. The student shows under **Skipped** with the reason, with **Retry** (back to the front of the line) and **×** to dismiss. A blocker the helper doesn't recognise is treated the same way, so it never waits forever on something that won't clear.
- **Destination full.** If HallPass puts the pass in its own waitline because the destination is at capacity, the helper leaves it there. It shows in **Out now** as waiting, and the 7-minute timer holds until HallPass makes it active. **Cancel** takes it out of the waitline.
- **Passes you end by hand.** If you end or reject a pass in HallPass yourself, the helper notices on its next look and clears it from **Out now**, so the next student can go. (It only does this when the whole My passes list is showing, with no filter or collapsed section hiding anything.)
- **Queue.** Type a name and press Enter, or tap one of the names it suggests from your class lists. Names that aren't on your list are used as typed. Pick the destination first (it remembers the last one). **↑** moves someone up; **×** takes them out of line.
- **Pause / Resume.** Pause holds the line (passes that are out still end on time). If the helper can't make a pass, for example two students in HallPass have the same name, it pauses by itself and says why. Sort it out in HallPass, take that student out of the queue if needed, then **Resume**.
- **Out now.** Who's out, with a timer. **Back** ends the pass in HallPass right away and sends the next student (**Cancel** for a pass still waiting in HallPass's line). **×** only clears the row, for a pass you already ended in HallPass yourself. If a pass couldn't be ended on time, the row turns red and says why.
- **Pass history.** Under **Out now**, **Pass history** lists what happened to each pass, newest first: made, ended (by the timer, by Back, or by you in HallPass), waiting in HallPass's line, skipped by HallPass, and the ones that didn't work. A problem is marked ✗ in red with the helper's own explanation (for example "More than one student matches" or "HallPass wasn't open"). **Problems only** hides the ones that worked. It keeps the last 100 and **Clear history** (press twice) empties it. It stays in this browser, like the queue.
- **Built-in setup guide.** The top of the side panel lists which of GoGuardian's three pages (HallPass, the home screen, the Create Pass window) the helper can see, and walks you through the next step. It folds itself away once you're set up, and stays under **Help and setup guide**. It also says how to send Claude a page outline.
- **Two ways a pass is made, both built in.** (1) The HallPass website, campus.goguardian.com: the helper clicks **New Pass** and fills in the student and destination. (2) The GoGuardian home screen, teacher.goguardian.com/classrooms/active: the helper clicks **Create Pass**, a small window opens, the helper picks the site (two "Choose a site" steps, first the choice, then **Select**) and fills in the student and destination there. If that window is already open it uses it directly.
- **Pick one way at a time.** A switch under the status line, **Make and end passes through**, chooses HallPass website or Home screen → Create Pass window. The helper uses only that way, for making and ending, and never switches by itself. If the chosen way's page isn't open, it says so plainly and waits. Chrome may block a window the helper opens; if the queue pauses saying the window didn't open, click Create Pass yourself once and Resume.
- **Ending passes has the same two ways.** On the HallPass website, the helper ends a pass by clicking **End Pass** in the student's pass box, opening the box first (a click on the student's button) only if it's closed. From the home screen, the helper clicks the student's button, then **End Pass** and **Close** in the small window. When time is up or you press Back, the helper ends the pass the way the switch says.
- **Destinations.** Bathroom, water and the rest are chosen by name from your Settings list, the same way you'd pick them in HallPass. Each can have its own end time in Settings (**Different time for a destination**); a destination without one uses the usual time. Out now counts down each pass by its own time.
- **HallPass has to stay open.** The helper works in your open HallPass tab. While it makes or ends a pass, it brings that tab forward for a moment and then switches back. To keep that out of sight (say, on a projector), give HallPass its own Chrome window. The side panel shows a note when HallPass shares a window with your other tabs.
- **Notices.** Pop-up notices say "A pass ended" without the student's name, unless you turn that off in Settings. Settings also has **Clear all saved students**, which erases class lists, the queue and the Out now list from this browser.
- **If the helper isn't sure it made a pass.** When HallPass doesn't answer after the clicks, the queue pauses and asks you to check HallPass before you press Resume, so no one gets two passes.
- **Where it runs.** Only on campus.goguardian.com, teacher.goguardian.com and hallpass.goguardian.com. Needs Chrome 120 or newer.
- **Name-free page outline.** If the helper gets stuck, use **Copy outline of open GoGuardian pages**. It produces a text outline of every open GoGuardian page with student and staff names turned into "Xxxxx". Look it over, then send it to yourself.

## At school: setting it up

1. **Get the files:** on the repo's GitHub page, click **Code → Download ZIP**. The header at the top of the side panel says which version you have, such as "0.5.6 stable". You can do this at school, or at home and then email or Drive the .zip to your school account. There's no student data in it.
2. **Unzip it:** right-click the .zip and choose **Extract All**. Chrome can't load an extension from inside a .zip.
3. **Load it:** go to `chrome://extensions`, turn on **Developer mode** (top right), and click **Load unpacked**. Open the extracted folder and keep going until you reach the folder named **`hallpass-helper`**: the one with `manifest.json` directly inside it. Choose that folder.
   - On Windows the path usually looks like `Downloads\rinker-hallpass-helper-stable\rinker-hallpass-helper-stable\hallpass-helper` (the middle part is the name of the branch you downloaded).
   - If Chrome says **"Manifest file is missing or unreadable"**, you chose a folder above `hallpass-helper`. Go one level deeper.
4. Pin the extension, click its icon to open the side panel, and click **Settings**. Fill in:
   - your destinations, exactly as HallPass shows them (school, name and room are optional: they only help hide names in the page outline)
   - whether pop-up notices leave out student names (on by default)
   - how many of your students can be out at once (1) and when passes end (7 minutes)
   - optionally, a different end time for a destination (for example water shorter than the bathroom). Boxes appear under the end time for each destination you listed; leave a box empty and that destination uses the usual time
   - your class lists, so names are suggested as you type (optional)
5. Under the status line, set **Make and end passes through** to the way you use HallPass: the website, or the home screen with the Create Pass window.
6. Type a student into the queue and watch the helper make the pass.
7. Stuck somewhere? Click **Copy outline of open GoGuardian pages** at the bottom of the side panel (names hidden) and paste it to Claude.
Updating later: remove the old HallPass Helper card in `chrome://extensions`, then use **Load unpacked** on the new download's `hallpass-helper` folder. (Or replace the folder and click the reload arrow.) Reload any open GoGuardian tabs afterward.

## Not checked on the real site yet

- **Rejecting a blocked pass** (a student who used all their passes today), **leaving a pass in HallPass's waitline**, and **clearing passes you ended by hand** were built from saved copies of HallPass screens, not tried live. If any of these misbehave, turn the queue off with **Pause** and send the page outline (**Copy outline of open GoGuardian pages**, at the bottom of the side panel).
- **The Create Pass window way** (home screen) hasn't been tried on campus.goguardian.com since GoGuardian moved HallPass there.

## Development

Plain JavaScript, no build step.

```sh
cd hallpass-helper
npm test                                      # logic tests (Node)
npm install                                   # once, for the browser test
npm run test:e2e                              # loads the extension in Chromium against mock & saved name-free HallPass pages
```

`e2e/run.mjs` serves the mock page at `hallpass.goguardian.com` (and at `teacher.goguardian.com` as a stand-in home screen), then:
- checks the built-in steps install on their own, with a way for an open pass box and a closed one
- queues four students and checks only one is in HallPass at a time
- clicks Back, and fast-forwards a pass past 7 minutes, checking the next student goes each time
- checks a same-name student pauses the queue, and that Pause and Resume work
- checks passes go to the HallPass tab with the home screen in front
- page states: student third in the list, pass box already open (and another student's too), another student's box open and theirs closed, a pop-up in the way, a way that gets stuck and the next way that finishes, a long list that has to be scrolled, a form that's already open
- switches to the home screen → pop-up way and checks passes are made in the pop-up, not in the main HallPass tab, then switches back
- checks that the pass history lists passes that worked and ones that didn't, with the reason
- checks each destination's own end time
- checks that the outline has no names
- replays the built-in steps themselves (both ways, making and ending) on `e2e/mock-campus.html`, a page laid out the way `lib/builtin.js` describes HallPass. It mirrors what the steps assume; the real site is still checked by hand
- checks notices leave out names, and that a leftover Teach flag in a tab doesn't stall the helper

Set `E2E_SHOTS=/some/dir` to save screenshots.

| File | What it does |
|---|---|
| `lib/names.js` | Reads pasted rosters, makes short student labels, searches names |
| `lib/queue.js` | The queue: name suggestions, who goes next, which passes are due to end |
| `lib/storage.js` | Saved settings and their defaults |
| `lib/tabs.js` | Finds the GoGuardian tab to work in (HallPass, the home screen or the Create Pass window) |
| `content/core.js` | Plain-data helpers: guessing step roles, removing names, matching names, the outline's name filter |
| `content/describe.js` | Describes an element so it can be found again after HallPass redraws |
| `content/state.js` | Reads Pass Details and My passes: blockers, waiting or active, rejecting a waiting pass |
| `content/replay.js` | Runs the ways for a job: looks at the screen, skips what's done, clears pop-ups, tries the next way |
| `content/outline.js` | The name-free page outline |
| `content/hallpass.js` | Answers the side panel and background inside HallPass or the home screen |
| `background.js` | Sends the next student when a spot opens, ends passes on time |
| `lib/methods.js` | The two ways a pass is made, their directions, and which one the switch picked |
| `lib/builtin.js` | The built-in steps for making and ending a pass, both ways (with what each screen looks like); installed on startup together with anything learned |
| `lib/guide.js` | Works out the setup guide: which pages are seen and what to do next |
| `sidepanel/` | Side panel: queue, way-to-make-passes switch, Out now, setup and help, and the page outline button (`outline.js`) |
| `options/` | Settings page |
