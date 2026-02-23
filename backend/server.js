const express = require('express');
const cors = require('cors');
const http = require('http');
const { WebSocketServer } = require('ws');

const { startDiscovery } = require('./discovery');
const { fetchDeviceStatus, fetchPlayerStatus, fetchEQState, sendCommand, sendTcpCommand } = require('./api');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const PORT = 3001;

// Stores discovered devices: { uuid: { ...state } }
const devices = new Map();
const pollingIntervals = new Map(); // uuid -> interval ID

app.get('/api/devices', (req, res) => {
    res.json(Array.from(devices.values()));
});

function broadcastState() {
    const data = JSON.stringify({ type: 'DEVICES_UPDATE', devices: Array.from(devices.values()) });
    wss.clients.forEach(client => {
        if (client.readyState === 1) client.send(data);
    });
}

// Single comprehensive polling loop per device
async function pollDevice(uuid) {
    const deviceRef = devices.get(uuid);
    if (!deviceRef) return;

    try {
        const [playerStatus, eqState] = await Promise.all([
            fetchPlayerStatus(deviceRef.ip),
            fetchEQState(deviceRef.ip)
        ]);

        // Get fresh reference in case WS mutations happened during await
        const currentDevice = devices.get(uuid);
        if (!currentDevice) return;

        const cachedEq = currentDevice.eq || { treble: 0, mid: 0, bass: 0, balance: 0, maxVolume: 100, preset: 0, deepBass: false, deepBassLevel: 0, crossover: 50, crossoverEnabled: false };
        const mergedPreset = (eqState.preset === 0 && cachedEq.preset !== undefined) ? cachedEq.preset : eqState.preset;

        const updatedPlayer = {
            ...currentDevice.player,
            ...(playerStatus || {}),
            vol: playerStatus?.vol ? parseInt(playerStatus.vol) : (currentDevice.player?.vol || 0),
            mute: playerStatus?.mute === '1',
            mode: playerStatus?.mode || '0'
        };

        const updatedEq = {
            ...cachedEq,
            ...(Object.keys(eqState).length > 1 ? eqState : {}),
            preset: mergedPreset
        };

        currentDevice.player = updatedPlayer;
        currentDevice.eq = updatedEq;
        currentDevice.lastSeen = Date.now();
        currentDevice.isOnline = true;

        // Sync extra DSP parameters via TCP
        const parseTcpVal = async (cmdStr, parseFn) => {
            const res = await sendTcpCommand(currentDevice.ip, cmdStr);
            if (res && res.includes('RAKOIT:')) {
                const parts = res.split(':');
                if (parts.length >= 3) {
                    parseFn(parts[2].split('&')[0]);
                }
            }
        };

        try {
            await parseTcpVal('MCU+PAS+RAKOIT:TRE&', v => currentDevice.eq.treble = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:MID&', v => currentDevice.eq.mid = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:BAS&', v => currentDevice.eq.bass = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:BAL&', v => currentDevice.eq.balance = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:VBI&', v => currentDevice.eq.deepBassLevel = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:VBS&', v => currentDevice.eq.deepBass = (v === '1'));
            await parseTcpVal('MCU+PAS+RAKOIT:MXV&', v => currentDevice.eq.maxVolume = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:CFF&', v => currentDevice.eq.crossover = parseInt(v));
            await parseTcpVal('MCU+PAS+RAKOIT:CFE&', v => currentDevice.eq.crossoverEnabled = (v === '1'));
        } catch (e) { }

        broadcastState();

        const delay = currentDevice.player?.status === 'play' ? 1500 : 3500;
        pollingIntervals.set(uuid, setTimeout(() => pollDevice(uuid), delay));

    } catch (err) {
        console.log(`Device offline or polling failed: ${deviceRef.name} (${deviceRef.ip})`);
        const currentDevice = devices.get(uuid);
        if (currentDevice) {
            currentDevice.isOnline = false;
            broadcastState();
            pollingIntervals.set(uuid, setTimeout(() => pollDevice(uuid), 15000));
        }
    }
}

// Handle freshly discovered devices
async function handleDeviceFound(info) {
    // If we already know the IP, just update lastSeen
    for (let [, dev] of devices) {
        if (dev.ip === info.ip) {
            dev.lastSeen = Date.now();
            return;
        }
    }

    try {
        console.log(`Probe new device at ${info.ip}...`);
        const status = await fetchDeviceStatus(info.ip);

        if (status && status.uuid) {
            console.log(`Found Arylic device: ${status.DeviceName}`);

            const newDevice = {
                uuid: status.uuid,
                name: status.DeviceName,
                ip: info.ip,
                mac: status.MAC,
                firmware: status.firmware,
                isOnline: true,
                lastSeen: Date.now(),
                player: null,
                eq: null
            };

            devices.set(status.uuid, newDevice);
            broadcastState();

            // Start polling loop
            if (!pollingIntervals.has(status.uuid)) {
                pollDevice(status.uuid);
            }
        }
    } catch (err) {
        // Not a valid Arylic device or offline
    }
}

// Start device discovery routines
startDiscovery(handleDeviceFound);

// Forced manual probe for the user's specific Amp 2.1 on startup
setTimeout(() => {
    handleDeviceFound({ ip: '192.168.3.252', source: 'Manual' });
}, 1000);

wss.on('connection', (ws) => {
    console.log('UI client connected');
    ws.send(JSON.stringify({ type: 'DEVICES_UPDATE', devices: Array.from(devices.values()) }));

    // Handle incoming commands from UI
    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'COMMAND') {
                const { ip, command } = data;
                if (command.includes('RAKOIT:')) {
                    await sendTcpCommand(ip, command);
                } else {
                    await sendCommand(ip, command);
                }

                const device = Array.from(devices.values()).find(d => d.ip === ip);
                if (device) {
                    if (!device.eq) device.eq = { treble: 0, mid: 0, bass: 0, balance: 0, maxVolume: 100, preset: 0, deepBass: false, deepBassLevel: 0, crossover: 50 };

                    if (command.includes('RAKOIT:TRE:')) device.eq.treble = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:MID:')) device.eq.mid = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:BAS:')) device.eq.bass = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:BAL:')) device.eq.balance = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:MXV:')) device.eq.maxVolume = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:VBS:')) {
                        const val = command.split(':')[2].replace('&', '');
                        device.eq.deepBass = (val === '1' || val === 'T' || val === 'ON');
                    }
                    if (command.includes('RAKOIT:VBI:')) device.eq.deepBassLevel = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:CFE:')) {
                        const val = command.split(':')[2].replace('&', '');
                        device.eq.crossoverEnabled = (val === '1' || val === 'T' || val === 'ON');
                    }
                    if (command.includes('RAKOIT:CFF:')) device.eq.crossover = parseInt(command.split(':')[2]);
                    if (command.includes('RAKOIT:EQS:')) device.eq.preset = parseInt(command.split(':')[2]);

                    // Give hardware a short moment to apply the command before polling
                    clearTimeout(pollingIntervals.get(device.uuid));
                    pollingIntervals.set(device.uuid, setTimeout(() => pollDevice(device.uuid), 800));
                }
            }
        } catch (err) {
            console.error('WebSocket message error:', err);
        }
    });
});

server.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
    console.log('Listening for Arylic devices on the network...');
});
