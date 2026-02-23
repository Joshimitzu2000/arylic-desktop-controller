import { useState, useEffect, useRef } from 'react';
import { Play, Pause, SkipForward, SkipBack, Volume2, Settings, MonitorSpeaker, RefreshCcw, Wifi, Bluetooth, Monitor, HardDrive, Disc, Cable } from 'lucide-react';
import './index.css';

const WS_URL = 'ws://127.0.0.1:3001';

// Mapping of input modes based on Arylic/Linkplay specs
const SOURCE_MODES = {
    '10': { name: 'WiFi/Net', cmd: 'wifi', icon: Wifi },
    '31': { name: 'Spotify', cmd: 'wifi', icon: Wifi },
    '40': { name: 'Line-In', cmd: 'line-in', icon: Cable },
    '41': { name: 'Bluetooth', cmd: 'bluetooth', icon: Bluetooth },
    '43': { name: 'Optical', cmd: 'optical', icon: Disc },
    '47': { name: 'Line-In 2', cmd: 'line-in2', icon: Cable },
    '51': { name: 'PC USB', cmd: 'PCUSB', icon: Monitor },
    '11': { name: 'USB Disk', cmd: 'udisk', icon: HardDrive }
};

export default function App() {
    const [devices, setDevices] = useState([]);
    const [activeId, setActiveId] = useState(null);
    const [connected, setConnected] = useState(false);
    const ws = useRef(null);

    useEffect(() => {
        function connect() {
            ws.current = new WebSocket(WS_URL);

            ws.current.onopen = () => setConnected(true);
            ws.current.onclose = () => {
                setConnected(false);
                setTimeout(connect, 2000);
            };

            ws.current.onmessage = (event) => {
                const message = JSON.parse(event.data);
                if (message.type === 'DEVICES_UPDATE') {
                    const sorted = message.devices.sort((a, b) => {
                        if (a.isOnline === b.isOnline) return a.name.localeCompare(b.name);
                        return a.isOnline ? -1 : 1;
                    });
                    setDevices(sorted);
                }
            };
        }
        connect();
        return () => ws.current?.close();
    }, [activeId]);

    const sendCommand = (ip, command) => {
        if (ws.current?.readyState === WebSocket.OPEN) {
            ws.current.send(JSON.stringify({ type: 'COMMAND', ip, command }));
        }
    };

    const activeDevice = devices.find(d => d.uuid === activeId);

    return (
        <div className="min-h-screen flex text-white font-sans bg-[#0f1115]">
            {/* Sidebar: Device List */}
            <div className="w-72 bg-[#1a1d24] border-r border-[#252932] flex flex-col">
                <div className="p-6 border-b border-[#252932] flex justify-between items-center">
                    <h1 className="text-xl font-bold tracking-tight">Devices</h1>
                    <div className="flex items-center gap-3">
                        <button onClick={() => window.location.reload()} className="p-1 text-gray-400 hover:text-white transition-colors" title="Reload Application">
                            <RefreshCcw size={16} />
                        </button>
                        <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`}></span>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {devices.length === 0 && (
                        <div className="text-center text-gray-500 mt-10 text-sm">Searching...</div>
                    )}
                    {devices.map(device => {
                        const modeInfo = SOURCE_MODES[device.player?.mode] || SOURCE_MODES['10'];
                        const ModeIcon = modeInfo.icon;

                        return (
                            <button
                                key={device.uuid}
                                onClick={() => device.isOnline && setActiveId(device.uuid)}
                                className={`w-full text-left p-4 rounded-xl transition-all ${activeId === device.uuid
                                    ? 'bg-[#3b82f6] text-white shadow-lg shadow-blue-500/20'
                                    : 'bg-[#252932] hover:bg-[#2d323d] text-gray-300'
                                    } ${!device.isOnline ? 'opacity-50' : ''}`}
                            >
                                <div className="flex justify-between items-center mb-2">
                                    <span className="font-semibold truncate pr-2">{device.name}</span>
                                    <ModeIcon size={16} className={activeId === device.uuid ? 'text-white' : 'text-gray-400'} />
                                </div>
                                <div className="text-xs opacity-70 flex justify-between">
                                    <span>{device.ip}</span>
                                    {device.isOnline && <span>{modeInfo.name}</span>}
                                </div>
                            </button>
                        )
                    })}
                </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col h-screen overflow-y-auto">
                {activeDevice ? (
                    <DeviceController device={activeDevice} sendCommand={sendCommand} />
                ) : (
                    <div className="flex-1 flex items-center justify-center text-gray-500 flex-col gap-4">
                        <MonitorSpeaker size={48} className="opacity-20" />
                        <p>Select a device</p>
                    </div>
                )}
            </div>
        </div>
    );
}

function DeviceController({ device, sendCommand }) {
    const isPlaying = device.player?.status === 'play';
    const volume = device.player?.vol || 0;
    const title = device.player?.Title || 'No Music Selected';
    const artist = device.player?.Artist || '';
    const currentModeInfo = SOURCE_MODES[device.player?.mode] || SOURCE_MODES['10'];

    // Command helpers
    const cmd = (command) => sendCommand(device.ip, command);
    const eqCmd = (param, val) => cmd(`MCU+PAS+EQSet:${param}:${val}&`);

    return (
        <div className="flex-1 flex flex-col p-8 max-w-5xl mx-auto w-full">
            <div className="flex justify-between items-start mb-8">
                <div>
                    <h2 className="text-3xl font-bold mb-2">{device.name}</h2>
                    <div className="flex gap-4 text-sm text-gray-400">
                        <span>IP: {device.ip}</span>
                        <span>FW: {device.firmware}</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* LEFT COLUMN */}
                <div className="space-y-6">

                    {/* Source Selection */}
                    <div className="bg-[#1a1d24] rounded-2xl p-6 border border-[#252932]">
                        <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-widest mb-4">Input Source</h3>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                            {Object.entries({
                                'wifi': { name: 'WiFi/Net', icon: Wifi },
                                'bluetooth': { name: 'Bluetooth', icon: Bluetooth },
                                'line-in': { name: 'Line In', icon: Cable },
                                'optical': { name: 'Optical', icon: Disc },
                                'PCUSB': { name: 'PC USB', icon: Monitor },
                                'udisk': { name: 'USB Disk', icon: HardDrive }
                            }).map(([cmdStr, info]) => {
                                const Icon = info.icon;
                                const isActive = currentModeInfo.cmd === cmdStr;
                                return (
                                    <button
                                        key={cmdStr}
                                        onClick={() => cmd(`setPlayerCmd:switchmode:${cmdStr}`)}
                                        className={`flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${isActive
                                            ? 'bg-blue-500/10 border-blue-500 text-blue-400'
                                            : 'bg-[#252932] border-transparent text-gray-400 hover:bg-[#2d323d] hover:text-white'
                                            }`}
                                    >
                                        <Icon size={20} className="mb-2" />
                                        <span className="text-[10px] uppercase font-bold tracking-wider">{info.name}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Playback & Volume Control */}
                    <div className="bg-[#1a1d24] rounded-2xl p-6 border border-[#252932] shadow-xl">
                        <div className="mb-8">
                            <h3 className="text-xl font-bold mb-1 truncate">{title}</h3>
                            <p className="text-[#8b92a5] truncate">{artist}</p>
                        </div>

                        <div className="flex items-center justify-center gap-6 mb-8">
                            <button onClick={() => cmd('setPlayerCmd:prev')} className="p-3 text-gray-400 hover:text-white transition">
                                <SkipBack size={28} />
                            </button>
                            <button onClick={() => cmd(`setPlayerCmd:${isPlaying ? 'pause' : 'resume'}`)}
                                className="p-4 bg-white text-black hover:scale-105 rounded-full transition-transform">
                                {isPlaying ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="ml-1" />}
                            </button>
                            <button onClick={() => cmd('setPlayerCmd:next')} className="p-3 text-gray-400 hover:text-white transition">
                                <SkipForward size={28} />
                            </button>
                        </div>

                        <div className="flex items-center gap-4">
                            <Volume2 size={20} className="text-gray-400" />
                            <input
                                type="range" min="0" max="100" value={volume}
                                onChange={(e) => cmd(`setPlayerCmd:vol:${e.target.value}`)}
                                className="flex-1 h-2 bg-[#252932] rounded-lg appearance-none cursor-pointer accent-[#3b82f6]"
                            />
                            <span className="w-8 text-right font-mono text-sm">{volume}%</span>
                        </div>
                    </div>

                </div>



                {/* RIGHT COLUMN: Advanced EQ */}
                <div className="bg-[#1a1d24] rounded-2xl p-6 border border-[#252932] space-y-8">
                    <div className="flex justify-between items-center">
                        <h3 className="text-lg font-bold">Sound / EQ Settings</h3>
                    </div>

                    {/* EQ Presets */}
                    <div>
                        <h4 className="text-xs font-semibold text-gray-400 mb-3 uppercase tracking-wider">Presets</h4>
                        <div className="flex gap-2">
                            {['Flat', 'Classic', 'Pop', 'Jazz', 'Rock', 'Vocal'].map((preset, idx) => (
                                <button
                                    key={preset}
                                    onClick={() => {
                                        cmd(`MCU+PAS+RAKOIT:EQS:${idx}&`);
                                    }}
                                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${device.eq?.preset === idx
                                        ? 'bg-[#3b82f6] text-white'
                                        : 'bg-[#252932] text-gray-300 hover:bg-[#2d323d]'
                                        }`}
                                >
                                    {preset}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Traditional Bands */}
                    <div className="space-y-4">
                        <EQSlider name="Treble" value={device.eq?.treble || 0} onChange={(val) => cmd(`MCU+PAS+RAKOIT:TRE:${val}&`)} />
                        <EQSlider name="Mid" value={device.eq?.mid || 0} onChange={(val) => cmd(`MCU+PAS+RAKOIT:MID:${val}&`)} />
                        <EQSlider name="Bass" value={device.eq?.bass || 0} onChange={(val) => cmd(`MCU+PAS+RAKOIT:BAS:${val}&`)} />
                        <EQSlider
                            name="Balance"
                            min="-100" max="100"
                            value={device.eq?.balance || 0}
                            onChange={(val) => cmd(`MCU+PAS+RAKOIT:BAL:${val}&`)}
                            formatter={(v) => `${v}%`}
                        />
                    </div>

                    <div className="border-t border-[#252932] my-4"></div>

                    {/* Output Controls correctly ordered */}
                    <div className="space-y-6">

                        {/* Max Volume */}
                        <EQSlider
                            name="Max Volume"
                            min="1" max="100"
                            value={device.eq?.maxVolume || 100}
                            onChange={(val) => cmd(`MCU+PAS+RAKOIT:MXV:${val}&`)}
                            formatter={(v) => `${v}%`}
                        />

                        {/* Crossover Switch */}
                        <div className="flex justify-between items-center">
                            <span className="text-sm font-medium text-gray-300">Crossover Active</span>
                            <button
                                onClick={() => cmd(`MCU+PAS+RAKOIT:CFE:${device.eq?.crossoverEnabled ? '0' : '1'}&`)}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${device.eq?.crossoverEnabled ? 'bg-orange-500' : 'bg-[#252932]'}`}
                            >
                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${device.eq?.crossoverEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                            </button>
                        </div>

                        {/* Crossover Frequency */}
                        {device.eq?.crossoverEnabled && (
                            <EQSlider
                                name="Frequency"
                                min="50" max="300"
                                value={device.eq?.crossover || 50}
                                onChange={(val) => cmd(`MCU+PAS+RAKOIT:CFF:${val}&`)}
                                formatter={(v) => `${v}Hz`}
                            />
                        )}

                        {/* Deep Bass */}
                        <div className="flex justify-between items-center pt-2 border-t border-[#252932]">
                            <span className="text-sm font-medium text-gray-300">Deep Bass (Virtual)</span>
                            <button
                                onClick={() => {
                                    const turningOn = !device.eq?.deepBass;
                                    cmd(`MCU+PAS+RAKOIT:VBS:${turningOn ? '1' : '0'}&`);
                                    if (turningOn) {
                                        // Delay intensity reset slightly to prevent TCP packet collisions
                                        setTimeout(() => cmd('MCU+PAS+RAKOIT:VBI:0&'), 800);
                                    }
                                }}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${device.eq?.deepBass ? 'bg-blue-500' : 'bg-[#252932]'}`}
                            >
                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${device.eq?.deepBass ? 'translate-x-6' : 'translate-x-1'}`} />
                            </button>
                        </div>

                        {/* Deep Bass Intensity */}
                        {device.eq?.deepBass && (
                            <EQSlider
                                name="Intensity"
                                min="0" max="100"
                                value={device.eq?.deepBassLevel || 0}
                                onChange={(val) => cmd(`MCU+PAS+RAKOIT:VBI:${val}&`)}
                                formatter={(v) => `${v}%`}
                            />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}


function EQSlider({ name, value, min = -10, max = 10, onChange, formatter = (v) => `${v > 0 ? '+' : ''}${v}dB` }) {
    const [localVal, setLocalVal] = useState(value);
    const [isDragging, setIsDragging] = useState(false);
    const timeoutRef = useRef(null);

    useEffect(() => {
        if (!isDragging) {
            setLocalVal(value);
        }
    }, [value, isDragging]);

    const handleChange = (e) => {
        const val = parseInt(e.target.value);
        setLocalVal(val);

        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => onChange(val), 100);
    };

    return (
        <div className="flex items-center gap-4">
            <span className="w-16 text-sm text-gray-300">{name}</span>
            <input
                type="range" min={min} max={max} value={localVal}
                onMouseDown={() => setIsDragging(true)}
                onMouseUp={() => setIsDragging(false)}
                onTouchStart={() => setIsDragging(true)}
                onTouchEnd={() => setIsDragging(false)}
                onChange={handleChange}
                className="flex-1 h-1.5 bg-[#252932] rounded-lg appearance-none cursor-pointer accent-white"
            />
            <span className="w-12 text-right font-mono text-xs text-gray-400">{formatter(localVal)}</span>
        </div>
    );
}
