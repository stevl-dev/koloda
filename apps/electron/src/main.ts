import { BrowserWindow, Menu, app, dialog } from "electron";
import { createRequire } from "node:module";
import { join } from "node:path";
import { registerDataIpc } from "./data-ipc";
import { registerMediaIpc } from "./media-ipc";
import { registerMediaProtocol, registerMediaScheme } from "./media-protocol";
import { registerOptimizerIpc } from "./optimizer-ipc";
import { registerSyncIpc } from "./sync-ipc";
import { appDir, isDev } from "./env";
import type { KolodaDb } from "./koloda-db";
import { describeStartupError } from "./startup-error";
import { createWindow } from "./window";
import { registerWindowIpc } from "./window-ipc";

function configureUserData() {
  const override = process.env.KOLODA_USER_DATA;
  if (override) {
    app.setPath("userData", override);
    return;
  }

  if (process.platform === "darwin") {
    app.setPath("userData", join(app.getPath("home"), "Library", "Application Support", "koloda"));
  } else if (process.platform === "linux") {
    app.setPath("userData", join(app.getPath("home"), ".local", "share", "koloda"));
  } else {
    // WHY: `appData` is the roaming profile on Windows, which can be copied at each sign-in and sign-out, card files of
    // hundreds of megabytes included. Electron has no path name for the local one.
    app.setPath("userData", join(process.env.LOCALAPPDATA ?? app.getPath("appData"), "koloda"));
  }
}

function loadNativeAddon(): { KolodaDb: new (dbPath: string) => KolodaDb } {
  const req = createRequire(import.meta.url);
  const addonPath = isDev ? join(appDir, "..", "dist", "koloda_electron.node") : join(appDir, "koloda_electron.node");
  return req(addonPath);
}

configureUserData();

// WHY: one process per database file. The addon's single connection and one FIFO worker keep a read after a write
// consistent only inside one process, and a second process would run a second sync engine on the same file.
// The lock follows the user-data directory, so it must come after `configureUserData()`;
// `KOLODA_USER_DATA` then gives each e2e device a lock of its own.
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();

registerMediaScheme();

let isQuitting = false;

app.whenReady().then(() => {
  // INVARIANT: a second instance only hands over to the first; it must never open the database.
  if (!hasInstanceLock) return;

  const dbPath = join(app.getPath("userData"), "koloda.db");
  try {
    const native = loadNativeAddon();
    const db = new native.KolodaDb(dbPath);

    registerWindowIpc();
    registerDataIpc(db);
    registerMediaIpc(db, join(app.getPath("userData"), "pastes"));
    registerMediaProtocol(db);
    registerSyncIpc(db);
    registerOptimizerIpc(db);

    // WHY: Electron's default menu would give packaged builds reload, DevTools, and zoom.
    // A reload skips the close handshake (the reload keys in window.ts say why that loses data).
    // DevTools reaches every data channel.
    // A menu zoom bypasses the preload, so the level is not remembered (INTERFACE-SETTINGS.md §Desktop Zoom).
    // macOS keeps Edit for copy, paste, and undo, and Window for Cmd+W and Cmd+M; dev keeps the default menu.
    if (!isDev) {
      Menu.setApplicationMenu(
        process.platform === "darwin"
          ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }])
          : null,
      );
    }
    createWindow();
  } catch (error) {
    // WHY: a database that cannot open or migrate throws here, before any window exists.
    // Uncaught, it would leave a process with no window on Windows and Linux. With no window there is nothing to
    // flush, and a nonzero code tells a launcher the start failed.
    const { title, content } = describeStartupError(error, app.getLocale(), dbPath);
    dialog.showErrorBox(title, content);
    app.exit(1);
    return;
  }

  // WHY: macOS keeps the app running with no window; a dock click or relaunch must bring one back,
  // and so must a second launch, which focuses this instance instead.
  // Registered after startup so neither opens a window before the IPC handlers exist.
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) {
      createWindow();
      return;
    }
    if (win.isMinimized()) win.restore();
    win.focus();
  });
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("window-all-closed", () => {
  // WHY: the close handshake defers the first `close` (window.ts), which cancels a quit in progress.
  // So after Cmd+Q the window closes once the renderer has flushed, and the quit is asked for again here.
  if (process.platform !== "darwin" || isQuitting) app.quit();
});
