const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let pendingPdfPath = null;
let rendererReady = false;

function extractPdfPathFromArgs(argv) {
  for (const arg of argv) {
    if (!arg || arg.startsWith('--')) continue;
    const lower = arg.toLowerCase();
    if (lower.endsWith('.pdf') && fs.existsSync(arg)) {
      return path.resolve(arg);
    }
  }
  return null;
}

function sendPdfToWindow(filePath) {
  if (!filePath || !mainWindow || !rendererReady) return;
  try {
    const bytes = fs.readFileSync(filePath);
    const name = path.basename(filePath);
    mainWindow.webContents.send('open-pdf-file', { name, bytes });
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  } catch (err) {
    console.error('Failed to read PDF file:', err);
  }
}

// Single instance lock so double-clicking another PDF opens in the active desktop window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const pdfPath = extractPdfPathFromArgs(commandLine.slice(1));
    if (pdfPath) {
      if (rendererReady) sendPdfToWindow(pdfPath);
      else pendingPdfPath = pdfPath;
    } else if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

// macOS Open With support
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (filePath.toLowerCase().endsWith('.pdf')) {
    if (rendererReady) sendPdfToWindow(filePath);
    else pendingPdfPath = filePath;
  }
});

ipcMain.on('renderer-ready', () => {
  rendererReady = true;
  if (pendingPdfPath) {
    const p = pendingPdfPath;
    pendingPdfPath = null;
    sendPdfToWindow(p);
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 780,
    minHeight: 540,
    title: 'PDF Local Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });
}

app.whenReady().then(() => {
  pendingPdfPath = extractPdfPathFromArgs(process.argv.slice(1));
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
