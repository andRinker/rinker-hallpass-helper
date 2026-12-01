## HallPass Helper

[HallPass Helper](hallpass-helper/) is a Chrome extension for GoGuardian Hall Pass. You line students up in its side panel, it sends them to HallPass one at a time, and it ends each pass after 7 minutes (or a different time per destination, if you set one).

### Install the extension

1. On this page, click **Code → Download ZIP**.
2. Right-click the downloaded .zip and choose **Extract All**. Chrome can't load an extension from inside a .zip.
3. In Chrome, go to `chrome://extensions`, turn on **Developer mode** (top right), and click **Load unpacked**.
4. Open the extracted folder and keep going until you reach the folder named **`hallpass-helper`**: the one with `manifest.json` directly inside it. Choose that folder. On Windows the path usually looks like `Downloads\rinker-hallpass-helper-stable\rinker-hallpass-helper-stable\hallpass-helper` (the middle part is the name of the branch you downloaded, such as `stable`).

If Chrome says **"Manifest file is missing or unreadable"**, you chose a folder above `hallpass-helper`. Go one level deeper.

**Trying the tester version:** download <https://github.com/andRinker/rinker-hallpass-helper/archive/refs/heads/tester.zip> instead, remove the old HallPass Helper card on `chrome://extensions`, and use **Load unpacked** on its `hallpass-helper` folder. Its header says "tester".

Setup after installing (your settings and which way you make passes) is in the [HallPass Helper README](hallpass-helper/README.md).
