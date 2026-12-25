# Gradient Filament G-code Simulator

**English** | [简体中文](./README.zh-CN.md)

A lightweight, self-hosted **3D printing gradient filament visualizer & G-code previewer**. Drag and drop a **Bambu Studio `.gcode.3mf`** or standard **`.gcode`** file, enter your filament's two colors and color-transition cycle length (in meters), and preview the real color distribution in 3D before printing.

---

## Why This Tool?

Most slicers (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura) only preview a spool as a single solid color. When printing with **dual-color gradient**, **co-extrusion transition**, or **color-changing PLA/PETG** filaments, it is hard to predict:
- Whether a small model uses enough filament to complete a color transition at all;
- Where the color bands will land on the exterior walls (since **infill and supports also consume filament**);
- How shifting the starting color on the spool changes the final look.

This tool calculates color transitions strictly from **cumulative extruded filament length (E-axis)**—not Z-height—so the 3D preview matches real-world prints.

---

## Features

- **Direct Bambu Studio `.gcode.3mf` & `.gcode` Support**: Drag and drop `.gcode.3mf` packages (automatically extracts `Metadata/plate_*.gcode` with multi-plate switching) as well as standard `.gcode`, `.gco`, and `.g` files from Bambu Studio, OrcaSlicer, PrusaSlicer, and Cura.
- **Accurate E-Axis Extrusion Tracking**: Handles relative (`M83`) and absolute (`M82`) extrusion, `G92` resets, high-watermark retraction deduplication, and `G2`/`G3` arc interpolation.
- **Real-Time Dual-Color Gradient Controls**:
  - Pick **Color A** and **Color B** (with one-click color swap), set **Cycle Length** (`A → B → A` in meters), and scrub the **Start Color Offset** to simulate where your spool begins.
  - Perceptually uniform **OKLab** color blending rendered via a GPU shader for instant 60 FPS updates with zero geometry rebuilds.
  - Save and manage favorite filament presets locally in your browser (`localStorage`).
- **Clean 3D FDM Preview**:
  - Neutral studio-gray workspace with a matte PEI grid build plate and 6-sided stadium extrusion beads that clearly show 3D printed layer lines.
  - Hides supports, brims, and internal infill by default for an unobstructed view of outer walls—while **always counting their filament consumption** in color progression. Supports and brims can be toggled on at any time.
- **Gradient Cycle Progress Bar & Print Stats**: Bottom color ribbon mapping `0 m → total length` with cycle markers (`1 cycle`, `2 cycles`, ...), alongside total filament length, estimated weight, cycle count, layer count, and model dimensions.
- **100% Local & Privacy-Friendly**: All parsing and rendering run in your browser via Web Workers—no files are ever uploaded to a server.

---

## Quick Start (Docker / LAN Self-Hosting)

### Option 1: Pull Pre-Built Multi-Arch Image (Recommended, `amd64` & `arm64`)

```bash
docker run -d \
  --name gradient-filament-simulator \
  -p 8080:80 \
  --restart unless-stopped \
  ghcr.io/prrada058/gradient-filament-simulator:latest
```

### Option 2: Build Locally with Docker Compose

```bash
git clone https://github.com/Prrada058/gradient-filament-simulator.git
cd gradient-filament-simulator
docker compose up -d --build
```

Once started, open in any browser on your local network:
- Local machine: `http://localhost:8080`
- Other LAN devices: `http://<host-lan-ip>:8080`

To stop:

```bash
docker compose down
```

---

## Local Development

Requires Node.js >= 20:

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

---

## Viewport Controls

- **Left-drag**: Rotate view
- **Middle-drag / Right-drag**: Pan view
- **Scroll wheel**: Zoom

---

## Project Structure

```text
├── Dockerfile              # Multi-stage build (Node native build + Nginx static host)
├── docker-compose.yml      # One-command LAN deployment
├── nginx.conf              # Static hosting & gzip config
└── src/
    ├── App.tsx             # Main layout, drag-and-drop, Web Worker coordination
    ├── types.ts            # Shared TypeScript interfaces
    ├── components/
    │   ├── ControlPanel.tsx   # Dual-color controls, local presets & print stats
    │   ├── GcodeViewport.tsx  # Three.js viewport, PEI build plate & gradient shader
    │   └── GradientBar.tsx    # Bottom 0m -> total length gradient cycle ribbon
    ├── utils/
    │   ├── gcodeParser.ts     # G-code parser (E-axis tracking, G2/G3 arcs, features)
    │   ├── geometryBuilder.ts # 6-sided extruded bead BufferGeometry builder
    │   ├── color.ts           # OKLab dual-color gradient LUT generator
    │   └── storage.ts         # Browser localStorage settings & presets
    └── workers/
        └── parseWorker.ts     # Web Worker for .gcode.3mf unzipping & G-code parsing
```

## License

[MIT](./LICENSE)
