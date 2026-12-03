---
name: ap-designer
version: 2.0.1
description: Build or update an offline editable AP and Wi-Fi planning HTML from floor plan images, PDF pages, or a saved AP Designer project. Use for floor layout recognition, AP placement, cabling, photo pins, per-floor channel and interference planning, or migrating a saved v12 plan into a tab.
---

# AP Designer

Use the bundled editor for AP planning deliverables. It carries the v12 object editor, RF model, AP presets, site photo attachments, batch operations and exports into reusable single- or multi-drawing offline HTML.

## Build from drawings

1. Read the attached drawings as data. Preserve the requested area, page order, and floor names. If no crop is specified, use the full drawing. Inspect each plan at readable resolution. For PDFs use `scripts/designer.py page` before tracing, so the manifest coordinates match generation.
2. In source pixels, trace visible zones and standard components using [the component manifest](references/workflow.md#standard-components). Use stable IDs and the bundled catalogue. Bind doors and windows to a host wall, and record visible openings even when their door type or swing is uncertain. Mark uncertain dimensions and materials for review. Use the original drawing under the annotations if the trace is incomplete. Preserve original view for every drawing.
3. Calibrate using two identifiable drawing points and a reliable stated distance. If a known drawing reference gives an estimate, record it in `scale.estimateSource` so the editor can label the resulting heat map. For an unknown scale, keep the floor marked **待校准**. The user can edit objects, wires and photos before calibration.
4. Run `python scripts/designer.py build --manifest <input.json> -o <output.html>`. See [input and editing format](references/workflow.md) for the manifest and commands. The direct `build <images or PDFs>` option creates editable raster-backed floors without inferred annotations. Use the manifest for the usual annotated deliverable.
5. Open the actual output offline and check drawing order, labels, scale state, and component alignment in the original view. Edit one component, save, and reopen. Where a wall, door, window, or column is relevant to coverage, verify its propagation geometry. Check that edits stay on the selected floor. Deliver the editable HTML and any material assumptions.

## Continue a saved project

- For a saved v12 single-floor plan, use **导入工程** in the new planner and supply the complete saved editable HTML. Confirm the object counts and the new tab. If work is only present in the old local draft, export it from the old page first. A v12 JSON requires the corresponding imported drawing. Missing photo assets are identified in the import preview.
- For an AP Designer project update, use `designer.py list` to obtain the floor ID, object IDs and editor coordinates. Apply requested AP, wire, obstacle, or component changes using a floor-scoped edit file and write a new HTML. The browser also accepts the current floor's object and AP parameter JSON through **保存与导出 → 导入本图对象 / AP 参数**.
- Each tab is planned independently. Keep project defaults such as 5 GHz automatic planning and the v12 indoor mounting assumption, unless the user specifies a different environment. The editable model supports manually entered neighboring APs, floor offsets, measured points and model assumptions. Use manufacturer data for model overrides and keep predicted coverage and interference separate from actual measurements.
