# Inputs and editing

Python 3.10 or later and Pillow read and crop drawings. PDF page rendering uses Poppler `pdftoppm` and page enumeration uses `pdfinfo`, both on PATH. If a renderer is unavailable, supply the desired PDF page as a PNG or JPEG. The finished HTML has no network or service dependency.

## Add a floor offline

Use `python scripts/designer.py build --blank -o editor.html` for a standalone empty editor. Save a new HTML after importing floors. In the generated HTML, **导入图纸或工程** accepts one PNG, JPEG or WebP (up to 32 MiB) as a new floor. The editor embeds a raster up to 3000 pixels on the long side. The whole image is the initial coverage area. It contains no inferred walls or scale. Use the manifest for cropping, exclusions, or annotations. Use the Python builder for PDFs.

In **概览**, choose **开始校准**, click two endpoints and enter metres. **放置 AP** stays active until Esc. **覆盖预测** opens the RF panel and shows the heat map when the current view has usable radios. Estimated scales are labeled separately. Even with a calibrated scale, RF coverage remains a model estimate. Download **保存与导出 → 保存离线 HTML** for an editable copy of all floors.

## Prepare a manifest

Use the position in the original image, before crop or resize. `crop`, `coverage`, and each `exclude` item use `[left, top, right, bottom]`. `coverage` defines the indoor heat-map area. `exclude` may mark lifts, shafts or other rectangles you do not want to model. `scale` is optional. Fill `metres` from a dimension or a user-supplied field measurement. A roof, outside walkway, or unclear region should be treated according to the requested planning scope.

```json
{
  "version": 1,
  "title": "办公区无线规划",
  "floors": [{
    "id": "office-4f",
    "name": "4F",
    "source": {"file": "4F.png"},
    "crop": [80, 50, 980, 660],
    "coverage": [90, 60, 960, 650],
    "scale": {"a": [100, 100], "b": [300, 100], "metres": 8.1},
    "rooms": [{"name": "会议室", "kind": "会议", "outline": [[100,100],[300,100],[300,210],[100,210]]}],
    "walls": [{"a": [100,100], "b": [300,100], "name": "会议室北墙", "material": "unknown"}]
  }]
}
```

The source path is relative to the manifest. A PDF source is `{"file":"plans.pdf","page":2}` with 1-based pages. Use `python scripts/designer.py page plans.pdf --page 2 -o page-2.png` to get the exact reference image. Declare each planning region as a separate floor entry, even when several regions come from the same page. Room IDs are optional. Explicit `label: [x,y]` can position text for irregular room polygons. Interior openings can be traced as separate wall segments with `material: "open"`. Set `redraw: true` only when the traced wall geometry is sufficient to replace the raster in the planning view.

The template exposes current per-band wall attenuation and model parameters in the heat-map panel. A trace can still be useful when wall composition is unknown. Mark it `unknown` and keep the assumed material in the review scope.

## Standard components

A Codex or other agent can submit the same versioned manifest. Use `version: 1` and `componentVersion: 1` at the top level. The [component catalogue](../assets/component-catalog.json) defines the type IDs, default styles and allowed RF materials. The [complete example](../assets/examples/component-input.json) runs against the bundled diagrams. It includes illustrative material and furniture choices that are noted on the components.

Place `components` in each floor. Give each item an explicit ID unique on the drawing. Coordinates and lengths at build time are **source-page pixels**. On a PDF, trace against the PNG from the `page` command for the same page number. The builder applies the crop and scale transform once. The project and CLI edit commands then use editor coordinates.

| Family | Required geometry in the source manifest | Example type |
| --- | --- | --- |
| Wall | `a: [x,y]`, `b: [x,y]`. Optional `thickness` in source pixels. | `wall.concrete`, `wall.brick`, `wall.drywall`, `wall.glass`, `wall.curtain`, `wall.metal`, `wall.block`, `wall.unknown` |
| Door or window | `wallId`, `offset` from wall point A to the centre of the opening, and `width`. | `door.single`, `door.double`, `door.sliding`, `door.roller`, `door.revolving`, `door.opening`, `door.unknown`, `window.glazing`, `window.internal` |
| Column | `center: [x,y]`, `width`, `depth`. Optional `angle` in degrees. | `column.rect`, `column.round`, `column.steel` |
| Fixed facility | Same geometry as a column. Optional `sourceDetail: true` for a reference outline over the original raster. Optional `detailLines` contains polylines of `[u,v]` points from 0 to 1 within the facility rectangle for the redraw. | `facility.stair`, `facility.lift`, `facility.shaft`, `facility.ramp`, `facility.escalator`, `facility.void` |
| Workstation or furniture | Same geometry as a column. | `desk.single`, `desk.cluster`, `furniture.meeting`, `furniture.table`, `furniture.booth`, `furniture.sofa`, `furniture.counter`, `furniture.storage`, `furniture.rack`, `furniture.chair`, `furniture.bed` |

For a visible opening with uncertain door type, use `door.unknown`. Use `door.opening` for a verified passage without a door leaf. Hinged doors can record `hinge: "a" | "b"` and `swing: "left" | "right"` relative to the wall direction from A to B. The values may be omitted when the drawing is unclear. Door state defaults to `unknown` and can be set to `open` or `closed`. Meeting tables may specify `seats` between 2 and 30 (default 8); workstation clusters (`desk.cluster`) and round tables (`furniture.table`) accept 2 to 12 seats (default 4).

Use `status: "assumed"` for components that need review and `status: "confirmed"` when verified. Use the `evidence` field to describe the source of a dimension, material or estimate. Walls get their RF material from the wall type (`wall.curtain` uses `glass`). Door, window and column materials default to `unknown`, except `column.steel` which defaults to `metal`. Optional `lossDb` contains values for `"2.4"`, `"5"` and `"6"`. The model uses the project assumptions where material and per-band loss are unavailable. A closed door or window fills its opening with its own attenuation. An open door or confirmed empty passage has no door attenuation. A ray passing through a column interior counts the column once. The furniture components support layout, with modeled partitions represented by separate obstacles.

> Compatibility note: Projects using the 8 extended CAD component types (`wall.curtain`, `door.revolving`, `column.steel`, `facility.escalator`, `facility.void`, `desk.cluster`, `furniture.table`, `furniture.bed`) require the updated editor and cannot be opened in older exported HTML files.

Use `walls` for legacy traces and independent survey obstacles. Record each physical wall once so it is counted once. Trace physical partitions around stairs and lift or utility shafts as walls if they affect RF. The facility footprint itself represents layout. Use `redraw: false` and the facility's `sourceDetail: true` when features such as winders, lift entrances or an irregular shaft already appear in the original drawing. Use `showRoomLabels: false` when the original labels are legible and would overlap generated labels. For drawing marks, add `annotations` with `type` (`outline`, `axis`, `dimension` or `entry`), at least two `points` or three for a closed outline, optional `name` and optional `label` coordinates.

Use `scale.estimateSource` to record the origin of an estimated drawing scale. The editor labels the scale and heat-map estimate until someone recalibrates it. For a ready-to-open planning example, add floor-level `aps` entries such as `{"id":"demo-ap","name":"Example AP","point":[180,240]}` and set `showHeat: true`. AP coordinates are source pixels, and the editor applies the default radio assumptions. Heat still requires a usable scale and a powered AP in the selected band.

In the editor, open **组件** from the left rail to browse the visual CAD component library or search existing components on the floor without blocking the canvas. Two selected points define a wall, an opening or the diagonal of an object. Click a component to change its parameters and drag to reposition it. Use **复制摆放** for furniture. Openings remain on their host during a drag. The component properties can change the host. After scale calibration, the size fields show metres. Toggle **图层 → 高亮待确认组件** to highlight components needing review.

Use **射频 → 射频障碍** to inspect modeled obstacles in the selected band and open the corresponding component or manual obstacle. **显示射频障碍** draws the model geometry over the plan. Open doors and lossless components contribute zero.

## Generate and edit

For AP device presets, working power, directional patterns and partial edits, see [AP radio inputs](radios.md).

```text
python scripts/designer.py build --manifest floor-input.json -o AP-Plan.html
python scripts/designer.py build --manifest assets/examples/component-input.json -o Component-Plan.html
python scripts/designer.py build Floor-4.png Floor-5.png -o AP-Raster.html
python scripts/designer.py list AP-Plan.html
python scripts/designer.py edit AP-Plan.html --patch floor-edits.json -o AP-Plan-updated.html
```

`list` reports the transformed editor coordinates. Use those coordinates for edits. Use an AP's real `id` to update it, even when the same label occurs on multiple floors. Object IDs for APs and wires are unique within that floor. The same change file can have multiple operations. Apply different floor IDs in separate edit files.

```json
{
  "schemaVersion": 1,
  "floorId": "office-4f",
  "operations": [
    {"op": "add", "type": "ap", "id": "ap-north", "values": {"name": "AP-01", "x": 122, "y": 95}},
    {"op": "update", "type": "ap", "id": "ap-north", "values": {"rf": {"heightM": 2.7}}},
    {"op": "add", "type": "wire", "id": "wire-01", "values": {"name": "L-01", "type": "网线", "points": [{"x":122,"y":95,"apId":"ap-north"},{"x":182,"y":95}]} }
  ]
}
```

Use `type: "component"` in the edit patch to add, update or remove standard components. The component's catalogue ID goes in `values.type`. For example, `{"op":"update","type":"component","id":"single-door","values":{"state":"open"}}`. To set geometry, use editor pixels from `list`. Rectangular components use `x` and `y` as their centre. Wall endpoints use `{"x": ..., "y": ...}`. If the patch removes a host wall, remove or rehost its openings in the same patch. A component type change that selects a different wall material should set the corresponding `material` in the patch as well.

The open editor applies the v12 RF defaults to a newly created AP with no RF configuration. To set a manufacturer preset or research-backed radio values, use **AP 射频参数 → 导出 AP 参数 JSON** on the target tab as the format source. An AP anchored wire keeps its end position if the AP is deleted. A selected AP ID and saved history are per drawing. Use a new output filename for CLI edits so embedded data loads as the intended revision.

The heat-map radio list identifies the generic indoor assumptions used before a model is selected. Inspect or edit the working EIRP and installation height from the AP's radio settings.

Use **更多操作（`···`）** in the top bar for targeted resets without losing unrelated work: **清除所有 AP 与布线** removes placed APs and cables while keeping floor plans, wall layouts, site photos, and scale calibration; **清除添加的墙体布局** removes user-added/edited walls, doors, components, and manual obstacles and restores the skill's initial component baseline (`baseComponents`) while keeping APs, cables, site photos, and scale calibration. Save as HTML to carry the result to another browser.

## Review

- Use the example manifests and drawings in [examples](../assets/examples) to exercise both a calibrated and an uncalibrated tab. Switch to original view to check component anchors and exercise a door's width or state before saving.
- Test save/reopen with the complete HTML. Test project JSON for structural recovery and a single-floor SVG or PNG for sharing. If a photo attachment has no embedded bytes, the export cannot recover it from a thumbnail or file name.
- For migration, select **导入图纸或工程** and import the complete v12 HTML as a new tab. Check AP IDs and positions, cable anchors, photo attachments, wall losses, and saved channel choices. This migration reads the legacy data and drawing from the file.
