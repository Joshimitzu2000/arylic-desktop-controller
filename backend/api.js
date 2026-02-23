const axios = require('axios');
const net = require('net');


async function sendCommand(ip, command, timeout = 5000) {
    const url = `http://${ip}/httpapi.asp?command=${encodeURIComponent(command)}`;
    try {
        const response = await axios.get(url, { timeout });
        return response.data;
    } catch (err) {
        throw new Error(`Command failed ${url}: ${err.message}`);
    }
}

async function sendPassthrough(ip, passthroughCommand) {
    const fullCommand = `MCU+PAS+${passthroughCommand}&`;
    // We send passthrough via the same HTTP endpoint
    const url = `http://${ip}/httpapi.asp?command=${encodeURIComponent(fullCommand)}`;
    try {
        const response = await axios.get(url, { timeout: 3000 });
        return response.data;
    } catch (err) {
        throw new Error(`Passthrough failed ${url}: ${err.message}`);
    }
}

async function sendTcpCommand(ip, command) {
    return new Promise((resolve, reject) => {
        const payload = Buffer.from(command, 'utf8');
        const header = Buffer.alloc(20);

        header.writeUInt8(0x18, 0);
        header.writeUInt8(0x96, 1);
        header.writeUInt8(0x18, 2);
        header.writeUInt8(0x20, 3);

        header.writeUInt32LE(payload.length, 4);

        let checksum = 0;
        for (let i = 0; i < payload.length; i++) checksum += payload[i];
        header.writeUInt32LE(checksum, 8);

        const packet = Buffer.concat([header, payload]);

        const client = new net.Socket();
        let responseData = '';

        client.connect(8899, ip, () => {
            client.write(packet);
        });

        client.on('data', (data) => {
            if (data.length > 20) {
                responseData += data.slice(20).toString('utf8');
            }
        });

        client.on('error', (err) => {
            console.warn(`TCP error on ${ip}:`, err.message);
            resolve(null);
        });

        setTimeout(() => {
            client.destroy();
            resolve(responseData);
        }, 150);
    });
}

async function fetchDeviceStatus(ip) {
    const status = await sendCommand(ip, 'getStatusEx');
    return status;
}

async function fetchPlayerStatus(ip) {
    const status = await sendCommand(ip, 'getPlayerStatus');

    // Decode hex values
    if (status) {
        ['Title', 'Artist', 'Album'].forEach(key => {
            if (status[key]) status[key] = hexToAscii(status[key]);
        });
    }
    return status;
}

async function fetchEQState(ip) {
    const preset = await sendCommand(ip, 'getEqualizer');

    // Note: This might fail on some firmware versions that don't support MCU+PAS+ over HTTP
    let eqValues = null;
    try {
        const rawEq = await sendPassthrough(ip, 'EQGet');
        if (typeof rawEq === 'string' && !rawEq.includes('unknown command')) {
            eqValues = { treble: 0, mid: 0, bass: 0, balance: 0, maxVolume: 100 };
            const bassMatch = rawEq.match(/bass:(-?\d+)/);
            const trebleMatch = rawEq.match(/treble:(-?\d+)/);
            const midMatch = rawEq.match(/mid:(-?\d+)/);

            if (bassMatch) eqValues.bass = parseInt(bassMatch[1]);
            if (trebleMatch) eqValues.treble = parseInt(trebleMatch[1]);
            if (midMatch) eqValues.mid = parseInt(midMatch[1]);
        }
    } catch (err) {
        console.warn('Failed to fetch detailed EQ from', ip, err.message);
    }

    return {
        preset: parseInt(preset) || 0,
        ...(eqValues || {})
    };
}

function hexToAscii(hexStr) {
    if (!hexStr || hexStr === '0') return '';
    let ascii = '';
    for (let i = 0; i < hexStr.length; i += 2) {
        const part = hexStr.substr(i, 2);
        if (part) {
            ascii += String.fromCharCode(parseInt(part, 16));
        }
    }
    return ascii;
}

module.exports = {
    sendCommand,
    sendPassthrough,
    fetchDeviceStatus,
    fetchPlayerStatus,
    fetchEQState,
    sendTcpCommand
};
