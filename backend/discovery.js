const dgram = require('dgram');
const mdns = require('multicast-dns')();

function startDiscovery(onDeviceFound) {
    // 1. mDNS Discovery (_linkplay._tcp)
    mdns.on('response', (response) => {
        const ptrAnswers = response.answers.filter(a => a.type === 'PTR' && a.name === '_linkplay._tcp.local');
        if (ptrAnswers.length > 0) {
            const srvAnswers = response.answers.filter(a => a.type === 'SRV');
            const aAnswers = response.answers.filter(a => a.type === 'A');

            if (srvAnswers.length > 0 && aAnswers.length > 0) {
                onDeviceFound({
                    ip: aAnswers[0].data,
                    name: srvAnswers[0].name.split('.')[0],
                    source: 'mDNS'
                });
            }
        }
    });

    // Send mDNS query
    setInterval(() => {
        mdns.query({
            questions: [{ name: '_linkplay._tcp.local', type: 'PTR' }]
        });
    }, 10000);
    mdns.query({ questions: [{ name: '_linkplay._tcp.local', type: 'PTR' }] });

    // 2. SSDP Discovery
    const ssdpSearch = Buffer.from([
        'M-SEARCH * HTTP/1.1',
        'HOST: 239.255.255.250:1900',
        'MAN: "ssdp:discover"',
        'MX: 3',
        'ST: urn:schemas-upnp-org:device:MediaRenderer:1',
        '', ''
    ].join('\r\n'));

    const ssdpClient = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    ssdpClient.on('message', (msg, rinfo) => {
        const responseText = msg.toString();
        // Check for LinkPlay / Arylic identifiers in headers
        if (responseText.includes('LinkPlay') || responseText.includes('arylic') || responseText.includes('UP2STREAM')) {
            onDeviceFound({
                ip: rinfo.address,
                name: 'Unknown (Needs probe)',
                source: 'SSDP'
            });
        }
    });

    ssdpClient.bind(() => {
        try {
            ssdpClient.addMembership('239.255.255.250');

            const search = () => {
                ssdpClient.send(ssdpSearch, 0, ssdpSearch.length, 1900, '239.255.255.250');
            };

            search();
            setInterval(search, 15000); // Poll every 15s
        } catch (err) {
            console.error('SSDP bind error:', err.message);
        }
    });
}

module.exports = { startDiscovery };
