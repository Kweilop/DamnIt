const { app, BrowserWindow, dialog, ipcMain, protocol, net, session, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const SRC = path.join(__dirname, 'src');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win, dirty = false, force = false;
const allowed = new Set(); // fichiers choisis par l'utilisateur dans une boîte de dialogue
const autosave = () => path.join(app.getPath('userData'), 'reprise.damnit');

async function writeSafe(file, data) { // écrit à côté puis remplace : jamais de projet à moitié écrit
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, data); await fs.rename(tmp, file);
}

function createWindow() {
  win = new BrowserWindow({ width: 1480, height: 920, minWidth: 1180, minHeight: 700, backgroundColor: '#06070F', title: 'DamnIt', show: false,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#111628', symbolColor: '#8E9BBF', height: 57 },
    icon: path.join(SRC, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (force || !dirty) return;
    e.preventDefault();
    const c = dialog.showMessageBoxSync(win, { type: 'question', title: 'DamnIt', message: 'Enregistrer le projet avant de quitter ?', buttons: ['Enregistrer', 'Quitter sans enregistrer', 'Annuler'], defaultId: 0, cancelId: 2, noLink: true });
    if (c === 1) { force = true; fs.rm(autosave(), { force: true }).finally(() => win.close()); } else if (c === 0) win.webContents.send('save-and-quit');
  });
  win.loadURL('app://damnit/index.html');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', req => {
      const file = path.normalize(path.join(SRC, decodeURIComponent(new URL(req.url).pathname)));
      if (!file.startsWith(SRC + path.sep)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(file).toString());
    });
    const ok = new Set(['media', 'midi', 'speaker-selection']);
    session.defaultSession.setPermissionRequestHandler((_, perm, cb) => cb(ok.has(perm)));
    session.defaultSession.setPermissionCheckHandler((_, perm) => ok.has(perm));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}

ipcMain.handle('save', async (_, { name, filters, data, file }) => {
  let target = file && allowed.has(file) ? file : null;
  if (!target) {
    const r = await dialog.showSaveDialog(win, { defaultPath: name, filters });
    if (r.canceled) return null;
    target = r.filePath; allowed.add(target);
  }
  await writeSafe(target, data); return target;
});
ipcMain.handle('open', async (_, { filters, multi }) => {
  const r = await dialog.showOpenDialog(win, { filters, properties: multi ? ['openFile', 'multiSelections'] : ['openFile'] });
  if (r.canceled) return [];
  return Promise.all(r.filePaths.map(async f => { allowed.add(f); return { file: f, name: path.basename(f), data: await fs.readFile(f) }; }));
});
ipcMain.handle('autosave', (_, data) => writeSafe(autosave(), data));
ipcMain.handle('autosave-read', () => fs.readFile(autosave()).catch(() => null));
ipcMain.handle('autosave-clear', () => fs.rm(autosave(), { force: true }));
ipcMain.on('dirty', (_, d) => { dirty = d; });
ipcMain.on('title', (_, t) => win?.setTitle(String(t)));
ipcMain.on('quit', () => { force = true; win?.close(); });
