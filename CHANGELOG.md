# Changelog

All notable changes to AP Designer are documented in this file.

## [2.3.0] - 2026-12-28

- Create an empty offline editor with --blank or import PNG, JPEG and WebP floor plans into an existing project. Preview floor contents and scale status before import.
- Guide calibration, AP placement and coverage from each floor's overview. Show the next calibration point and distinguish a pending or estimated scale from an RF prediction. Avoid claiming coverage is visible on uncalibrated floors.
- Separate whole-project saves from single-floor exports. Clarify browser draft status, label RF estimates in the exported legend and report actual PNG dimensions.
- Keep the existing project and floor formats, including v12 import, and integrate the 2.1.0 radio changes and 2.2.0 planning tools documented below.

## [2.2.0]

- Marked coverage exclusions on heat maps and exports. Coverage statistics describe sampled grid cells, and point readings distinguish exclusions from points outside the analysis area.
- Added the Cisco CW9172I preset to the shared catalog used by the browser and CLI.
- Added same-floor AP property copying with multi-target selection, field selection, a difference preview, and a single undo action.

## [2.1.0]

- Added per-band mW inputs, reference power with backoff, and an optional directional transmit pattern for coverage, interference and channel planning.
- Preserved AP models and radio settings during manifest builds, aligned preset switching and manual channel edits, and shared the preset catalog with the CLI.
- Moved skill version metadata into the supported metadata section.

## [2.0.1] - 2026-12-04

### Fixed
- **Heatmap layer z-order** (`assets/editor.html`): Moved `#rf-heat-layer`, `#rf-risk-layer`, and `#room-highlight` above `#component-facility-layer` and `#component-furniture-layer` while keeping `#component-structure-layer` (walls, doors, windows, columns) on top. Workstations, conference tables, sofas, and non-excluded facilities now display smooth signal coverage without blocking pointer interaction (`pointer-events="none"`), while structural attenuation boundaries stay sharp.
- Added SVG layer z-order regression test (`tests/test_components.py`).

## [2.0.0] - 2026-12-03

Milestone release redesigning the offline planner UI, CAD component symbol library, and project cleanup controls while keeping manifest (`version: 1`), project (`schemaVersion: 1`), floor (`schemaVersion: 5`), and component catalog (`version: 1`) formats backward-compatible.

### Added
- **8 new CAD component types** (37 total): `wall.curtain`, `door.revolving`, `column.steel`, `facility.escalator`, `facility.void`, `desk.cluster`, `furniture.table`, and `furniture.bed`, driven generically by `defaultMaterial` and `seats` metadata.
- **Visual non-modal component flyout** (`#component-library-dialog`) with cached SVG CAD thumbnails rendered via `drawComponent` without blocking canvas interaction.
- **Split cleanup & reset controls** under the top `···` menu:
  - **清除所有 AP 与布线…** — clears all APs and cables across floors while preserving floor plans, wall layouts, site photos, and scale calibration.
  - **清除添加的墙体布局…** — restores components to each floor's immutable `baseComponents` skill baseline and clears manual RF obstacles while preserving APs, cables, site photos, and scale calibration.
- **Review highlight layer toggle** (`高亮待确认组件`) to surface `needsReview` / assumed components on the canvas.
- **Release version tracking**: `VERSION`, `SKILL.md` `version`, `designer.py --version`, HTML generator metadata, and `AP Designer v2.0.0` readout in the `···` menu.
- **Symbol gallery example** (`assets/examples/symbol-gallery-input.json`) and expanded JS/Python unit tests.

### Changed
- **Flat big-tech workbench UI** (`planner.html`, `editor.html`): 48px app bar, 36px underline floor tabs, 56px left icon+label tool rail (`选择 · 平移 · AP · 布线 · 照片点 · 组件`), edge-to-edge canvas with floating zoom bar and flat `#inspector` card, and a 320px right sidebar (`区域 · 对象 · 照片 · 射频`) with 5 collapsible RF subsections and live summary badges.
- **CAD-style architectural symbol rendering** (`component-editor.js`, `editor.html`): two-pass double-line walls with seamless corners and material hatch patterns (brick diagonal, block crosshatch, concrete poché, glass 3-line, curtain mullions), realistic hinged/sliding/roller/revolving doors and 4-line windows, solid concrete and I-beam steel columns, upright facility labels, shared chair sub-symbols, and heatmap-legible AP/wire/photo colors.
- **Performance**: removed `.paper` drop-shadow filter and enabled automatic simplified rendering mode above 1,500 components (`t40ZoomMs=0ms` at 2,000 components + 300 APs).

## [1.1.0] - 2026-12-03

- Added standard floor plan component catalog (29 types), canvas editing, CLI `edit` patches, and RF obstacle modeling (`a7cbd95`).

## [1.0.0] - 2026-12-03

- Initial AP Designer skill release (`3b1f3ea`).
