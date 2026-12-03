# Inputs and editing

Python 3.10 or later and Pillow read and crop drawings. PDF page rendering uses Poppler `pdftoppm` and page enumeration uses `pdfinfo`, both on PATH. If a renderer is unavailable, supply the desired PDF page as a PNG or JPEG. The finished HTML has no network or service dependency.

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

## Generate and edit

```text
python scripts/designer.py build --manifest floor-input.json -o AP-Plan.html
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

The open editor applies the v12 RF defaults to a newly created AP with no RF configuration. To set a manufacturer preset or research-backed radio values, use **AP 射频参数 → 导出 AP 参数 JSON** on the target tab as the format source. An AP anchored wire keeps its end position if the AP is deleted. A selected AP ID and saved history are per drawing. Use a new output filename for CLI edits so embedded data loads as the intended revision.

## Review

- Use the example manifest and drawings in [examples](../assets/examples) to exercise both a calibrated and an uncalibrated tab.
- Test save/reopen with the complete HTML. Test project JSON for structural recovery and a single-floor SVG or PNG for sharing. If a photo attachment has no embedded bytes, the export cannot recover it from a thumbnail or file name.
- For migration, select **导入工程** and import the complete v12 HTML as a new tab. Check AP IDs and positions, cable anchors, photo attachments, wall losses, and saved channel choices. This migration reads the legacy data and drawing from the file.
