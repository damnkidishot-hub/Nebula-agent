// Electron main process. Boots the embedded Express backend, then opens the window.
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { startServer } = require('./backend/server');

let mainWindow;
let serverInfo;

async function createWindow() {
  // Start backend on a random free port before loading the UI.
  serverInfo = await startServer();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 600,
    backgroundColor: '#0d1117',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Expose backend base URL to the renderer.
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.executeJavaScript(
      `window.__API_BASE__ = ${JSON.stringify('http://127.0.0.1:' + serverInfo.port)};`
    );
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'login.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

// Let the renderer pick a folder/file via native dialog (used by agent tools UI).
ipcMain.handle('dialog:openDirectory', async () => {
  const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('app:getApiBase', () => 'http://127.0.0.1:' + serverInfo.port);

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
