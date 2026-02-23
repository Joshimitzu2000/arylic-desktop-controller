<p align="center">
  <img src="assets/icon.png" alt="Arylic Audio Controller" width="128" height="128">
</p>

<h1 align="center">Arylic Desktop Controller</h1>

<p align="center">
  <strong>A full-featured desktop controller for the Arylic Amp 2.1 — with reverse-engineered DSP commands not found in any official documentation.</strong>
</p>

<p align="center">
  <a href="#quick-start-users">Download</a> •
  <a href="#features">Features</a> •
  <a href="#reverse-engineering-journey">Research</a> •
  <a href="#dsp-command-reference">Commands</a> •
  <a href="#build-from-source">Build</a> •
  <a href="#license">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue" alt="Platform">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License">
  <img src="https://img.shields.io/badge/electron-40-blueviolet" alt="Electron">
</p>

---

## What Is This?

A **cross-platform Electron desktop application** that gives you full control over your [Arylic Amp 2.1](https://www.arylic.com/) audio system — including **Deep Bass**, **Crossover**, **EQ Presets**, and **per-band EQ** — directly from your Windows or macOS computer.

Unlike the official mobile-only apps (4Stream, Go Control), this controller runs natively on your desktop and communicates with your amplifier over your local network via **TCP binary protocol** and **HTTP REST API**.

---

## Why Does This Exist?

Arylic's ecosystem is powerful hardware locked behind limited mobile apps. There is **no official desktop application**. The publicly documented API covers basic playback and volume control, but the advanced DSP features (Deep Bass, Crossover, hardware EQ presets) are completely absent from:

- The [Arylic HTTP API documentation](https://developer.arylic.com/)
- The [Linkplay/Up2Stream developer docs](https://github.com/nicholasgasior/arylic-amp-playground)
- Any community wiki or GitHub project we could find

This project fills that gap by **reverse-engineering the undocumented binary TCP protocol** used by the official Go Control Android app, making these features accessible from any platform.

---

## Reverse Engineering Journey

This section documents how we discovered the hidden DSP commands. This is the **first public documentation** of these commands.

### The Protocol

The Arylic Amp 2.1 (and other Linkplay-based devices) expose two communication channels:

| Channel | Port | Purpose |
|---------|------|---------|
| HTTP REST | 80 | Basic playback, volume, source, device info |
| Binary TCP (UART passthrough) | 8899 | Direct MCU/DSP register access |

The HTTP API is partially documented. The TCP channel is **completely undocumented**.

### How We Discovered It

1. **Traffic Interception**: Using [PCAPdroid](https://github.com/emanuele-f/PCAPdroid) on Android, we captured all network traffic between the official **Go Control** app and the amplifier while exercising every feature.

2. **Packet Analysis**: TCP connections to port 8899 revealed a consistent binary protocol:
   - **20-byte header**: Magic bytes `0x18 0x96 0x18 0x20`, followed by payload length (4 bytes LE), checksum (4 bytes LE), and padding
   - **UTF-8 payload**: UART commands in the format `MCU+PAS+RAKOIT:{CMD}:{VALUE}&`

3. **Command Brute-Forcing**: We systematically tested three-letter command codes by sending read queries (`MCU+PAS+RAKOIT:{CMD}&`) and observing which ones returned valid responses vs. silence.

4. **Timing Discovery**: The Deep Bass feature required an **800ms delay** between the enable command (`VBS:1`) and the intensity reset (`VBI:0`). Without this delay, the amplifier's DSP processor would crash or ignore the second command due to TCP packet collisions. This was discovered through extensive trial-and-error testing.

### Key Discoveries

| Feature | What We Found | Official Docs |
|---------|--------------|---------------|
| **Deep Bass On/Off** | `VBS:1` / `VBS:0` | ❌ Not documented |
| **Deep Bass Intensity** | `VBI:0` to `VBI:100` | ❌ Not documented |
| **Crossover Enable** | `CFE:1` / `CFE:0` | ❌ Not documented |
| **Crossover Frequency** | `CFF:50` to `CFF:300` (Hz) | ❌ Not documented |
| **EQ Presets (Hardware)** | `EQS:0` to `EQS:5` | ❌ Not documented |
| **Max Volume** | `MXV:1` to `MXV:100` | ❌ Not documented |
| **Mid Band EQ** | `MID:-10` to `MID:10` | ❌ Not documented |

> **Note**: The HTTP API's `setPlayerCmd:equalizer:mode:X` command exists but is **non-functional** on DSP-equipped boards like the Amp 2.1. The hardware ignores it and always reports `preset: 0`. The real command is `EQS:X` via TCP.

### The 800ms Deep Bass Constraint

When activating Deep Bass, the amplifier requires two sequential commands:
1. `VBS:1` — Enable the Deep Bass DSP module
2. `VBI:0` — Reset intensity to zero (prevents sudden bass surge)

If sent immediately back-to-back, the DSP processor drops the second command. We discovered that an **800ms minimum delay** between commands is required for reliable operation. This timing constraint is hardcoded in the official Go Control app and was verified through packet capture timing analysis.

---

## DSP Command Reference

All commands use the TCP binary protocol on port **8899** with the prefix `MCU+PAS+RAKOIT:`.

### Read a value
```
MCU+PAS+RAKOIT:{CMD}&
```
Response: `MCU+PAS+RAKOIT:{CMD}:{VALUE}&`

### Write a value
```
MCU+PAS+RAKOIT:{CMD}:{VALUE}&
```

### Command Table

| Command | Description | Range | Type |
|---------|------------|-------|------|
| `TRE` | Treble | -10 to 10 dB | Read/Write |
| `MID` | Mid | -10 to 10 dB | Read/Write |
| `BAS` | Bass | -10 to 10 dB | Read/Write |
| `BAL` | Balance | -100 to 100 | Read/Write |
| `MXV` | Max Volume Limit | 1 to 100 | Read/Write |
| `VBS` | Deep Bass Enable | 0 / 1 | Read/Write |
| `VBI` | Deep Bass Intensity | 0 to 100 | Read/Write |
| `CFE` | Crossover Enable | 0 / 1 | Read/Write |
| `CFF` | Crossover Frequency | 50 to 300 Hz | Read/Write |
| `EQS` | EQ Preset | 0-5 | **Write only** |

### EQ Preset Map

| Value | Preset |
|-------|--------|
| 0 | Flat |
| 1 | Classic |
| 2 | Pop |
| 3 | Jazz |
| 4 | Rock |
| 5 | Vocal |

### TCP Binary Header Format

```
Offset  Size  Description
0x00    1     Magic: 0x18
0x01    1     Magic: 0x96
0x02    1     Magic: 0x18
0x03    1     Magic: 0x20
0x04    4     Payload length (uint32 LE)
0x08    4     Payload checksum (uint32 LE, sum of all payload bytes)
0x0C    8     Reserved (zeros)
0x14    N     UTF-8 payload (the UART command string)
```

---

## Features

- 🔍 **Auto-Discovery** — Finds Arylic devices on your network via mDNS and SSDP
- 🎵 **Playback Control** — Play, pause, skip, volume
- 📻 **Source Selection** — WiFi, Bluetooth, Line-In, Optical, USB, PC USB
- 🎛️ **Full EQ Control** — Treble, Mid, Bass, Balance with real-time sliders
- 🔊 **Deep Bass** — Toggle + intensity slider (0-100%)
- 🔈 **Crossover** — Toggle + frequency control (50-300 Hz)
- 🎹 **Hardware EQ Presets** — Flat, Classic, Pop, Jazz, Rock, Vocal
- 📊 **Max Volume Limit** — Protect your speakers (1-100%)
- 🔄 **Live Sync** — Real-time state polling from hardware registers
- 💻 **Cross-Platform** — Windows (.exe) and macOS (.dmg)

---

## Quick Start (Users)

### Download

Go to the [**Releases**](../../releases) page and download:
- **Windows**: `Arylic.Audio.Controller.Setup.x.x.x.exe`
- **macOS**: `Arylic.Audio.Controller-x.x.x.dmg`

### Install

**Windows**: Run the installer → Next → Next → Install → Done. A desktop shortcut will be created.

**macOS**: Open the `.dmg` → Drag the app to Applications → Launch from Launchpad.

### Use

1. Make sure your Arylic Amp 2.1 is connected to the **same WiFi network** as your computer
2. Launch the app
3. Your device will appear in the left sidebar within seconds
4. Click on it to access all controls

> **Tip**: If your device doesn't appear automatically, the app also probes `192.168.3.252` by default. You can modify this in `backend/server.js`.

---

## Build From Source

### Prerequisites

- [Node.js](https://nodejs.org/) v18 or later
- [Git](https://git-scm.com/)

### Clone & Install

```bash
git clone https://github.com/Joshimitzu2000/arylic-desktop-controller.git
cd arylic-desktop-controller

# Install backend dependencies
npm install

# Install frontend dependencies
cd frontend && npm install && cd ..
```

### Run in Development Mode

```bash
npm run dev
```

This starts both the Vite dev server (hot reload) and the Electron window.

### Build Installers

**Windows** (from a Windows machine):
```bash
npm run build:win
```

**macOS** (from a Mac):
```bash
npm run build:mac
```

Or push to GitHub and let [GitHub Actions](.github/workflows/build-release.yml) build both automatically.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop Shell | Electron 40 |
| Frontend | React + Vite + Tailwind CSS 4 |
| Backend | Node.js + Express + WebSocket |
| Device Communication | TCP (port 8899) + HTTP REST (port 80) |
| Discovery | mDNS + SSDP |
| Build | electron-builder (NSIS for Windows, DMG for macOS) |
| CI/CD | GitHub Actions |

---

## Project Structure

```
├── main.js                    # Electron entry point
├── package.json               # Dependencies & build config
├── backend/
│   ├── server.js              # Express + WebSocket + TCP polling
│   ├── api.js                 # HTTP/TCP command interface
│   └── discovery.js           # Network device scanner
├── frontend/
│   ├── index.html             # Vite entry
│   ├── vite.config.js         # Build configuration
│   └── src/
│       ├── App.jsx            # Full React UI
│       ├── index.css          # Styles
│       └── main.jsx           # React mount
├── assets/
│   └── icon.png               # App icon
└── .github/workflows/
    └── build-release.yml      # CI/CD pipeline
```

---

## Contributing

Contributions are welcome! This project especially benefits from:

- Testing on other Linkplay-based devices (Up2Stream, etc.)
- Discovering additional UART commands
- UI/UX improvements

### How to contribute

1. Fork this repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Commit your changes (`git commit -m 'Add my feature'`)
4. Push to your branch (`git push origin feature/my-feature`)
5. Open a Pull Request

---

## Known Limitations

- **EQ Presets are write-only**: The `EQS` command applies the preset successfully, but reading the current preset always returns `0` (Flat). The app caches the last selected preset locally.
- **Deep Bass requires timing**: There is an 800ms mandatory delay between `VBS:1` and `VBI:0` to prevent DSP crashes.
- **Max Volume at 0 is unstable**: The hardware produces unpredictable behavior when `MXV` is set to `0`. The UI enforces a minimum of `1`.
- **macOS builds require a Mac**: Cross-compilation from Windows to macOS is not supported by Electron. Use GitHub Actions for macOS builds.

---

## Acknowledgments

- [Arylic](https://www.arylic.com/) for building excellent affordable multi-room audio hardware
- [Linkplay](https://www.linkplay.com/) for the underlying platform
- [PCAPdroid](https://github.com/emanuele-f/PCAPdroid) for making Android traffic capture accessible
- The [arylic-amp-playground](https://github.com/nicholasgasior/arylic-amp-playground) community for initial API documentation

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
