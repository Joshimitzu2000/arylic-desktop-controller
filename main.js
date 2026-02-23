const { app, BrowserWindow } = require('electron');
const path = require('path');

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 800,
        minWidth: 900,
        minHeight: 700,
        backgroundColor: '#0f1115',
        autoHideMenuBar: true,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        }
    });

    // Load UI based on environment
    if (app.isPackaged) {
        mainWindow.loadFile(path.join(__dirname, 'frontend', 'dist', 'index.html'));
    } else {
        mainWindow.loadURL('http://localhost:5173');
    }

    mainWindow.on('closed', function () {
        mainWindow = null;
    });
}

function startBackend() {
    // In a packaged Electron app, `node` is NOT available as a shell command.
    // We must require() the backend directly into Electron's own Node.js runtime.
    const backendPath = path.join(__dirname, 'backend', 'server.js');
    try {
        require(backendPath);
        console.log('Backend server started via require()');
    } catch (err) {
        console.error('Failed to start backend:', err);
    }
}

app.whenReady().then(() => {
    startBackend();

    // Small delay to allow backend to bind its HTTP + WebSocket port
    setTimeout(createWindow, 800);

    app.on('activate', function () {
        if (mainWindow === null) createWindow();
    });
});

app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
});
