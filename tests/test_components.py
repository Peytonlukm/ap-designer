import json
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import designer


class Components(unittest.TestCase):
    def test_blank_editor_roundtrip(self):
        from argparse import Namespace
        args = Namespace(blank=True, inputs=[], manifest=None, name="Blank")
        state = designer.build_project(args)
        self.assertEqual(state["floors"], [])
        self.assertIsNone(state["activeFloorId"])
        with TemporaryDirectory() as temp:
            page = Path(temp) / "empty.html"
            designer.write_project(state, page)
            self.assertEqual(designer.load_project(page), state)
        args.inputs = ["demo.png"]
        with self.assertRaisesRegex(ValueError, "--blank"):
            designer.build_project(args)

    def test_manifest_seeds_heat_with_documented_scale_and_keeps_facility_details(self):
        folder = ROOT / "assets" / "examples"
        data = {
            "source": {"file": "demo-4.png"},
            "scale": {"a": [50,60], "b": [250,60], "metres": 10, "estimateSource": "Drawing dimension"},
            "showHeat": True,
            "showRoomLabels": False,
            "aps": [{"id": "pilot-ap", "name": "Pilot AP", "point": [90,120]}],
            "components": [
                {"id": "stairs", "type": "facility.stair", "center": [430,260], "width": 50,
                 "depth": 70, "sourceDetail": True, "detailLines": [[[0, 0.5], [1, 0.5]]]},
                {"id": "column", "type": "column.round", "center": [290,240], "width": 26,
                 "depth": 18, "angle": 45},
            ],
        }
        floor = designer.image_floor(data, folder)
        project = floor["project"]
        self.assertEqual(project["scaleReference"], "Drawing dimension")
        self.assertTrue(project["scaleCalibrated"])
        self.assertTrue(project["rfSettings"]["visible"])
        self.assertFalse(floor["view"]["layers"]["labels"])
        self.assertEqual(project["aps"][0]["id"], "pilot-ap")
        self.assertTrue(project["components"][0]["sourceDetail"])
        self.assertEqual(project["components"][0]["detailLines"], [[[0, 0.5], [1, 0.5]]])
        self.assertNotIn("material", project["components"][0])

    def test_crop_and_round_trip_editor_coordinates(self):
        folder = ROOT / "assets" / "examples"
        data = json.loads((folder / "component-input.json").read_text(encoding="utf-8"))
        floor = designer.image_floor(data["floors"][0], folder)
        state = {"kind": designer.FORMAT, "schemaVersion": 1, "title": "Test", "floors": [floor]}
        items = {item["id"]: item for item in floor["project"]["components"]}
        factor = floor["source"]["width"] / 890
        self.assertAlmostEqual(items["north"]["a"]["x"], 18 + 15 * factor, places=3)
        self.assertAlmostEqual(items["single-door"]["offset"], 200 * factor)
        self.assertAlmostEqual(items["test-column"]["width"], 25 * factor)
        with TemporaryDirectory() as temp:
            path = Path(temp) / "build.html"
            designer.write_project(state, path)
            html_text = path.read_text(encoding="utf-8")
            self.assertEqual(designer.APP_VERSION, (ROOT / "VERSION").read_text(encoding="utf-8").strip())
            self.assertIn(f"AP Designer v{designer.APP_VERSION}", html_text)
            self.assertNotIn("%%APP_VERSION%%", html_text)
            recovered = designer.load_project(path)
        self.assertEqual(recovered["floors"][0]["project"]["components"], floor["project"]["components"])
        self.assertEqual(recovered["floors"][0]["baseComponents"], floor["project"]["components"])

    def test_cli_component_patch_is_atomic(self):
        folder = ROOT / "assets" / "examples"
        data = json.loads((folder / "component-input.json").read_text(encoding="utf-8"))
        floor = designer.image_floor(data["floors"][0], folder)
        original_base = json.loads(json.dumps(floor["baseComponents"]))
        state = {"floors": [floor]}
        patch = {"schemaVersion": 1, "floorId": floor["id"], "operations": [
            {"op": "remove", "type": "component", "id": "corridor-north"}
        ]}
        with self.assertRaisesRegex(ValueError, "host wall"):
            designer.apply_patch(state, patch)
        self.assertIn("corridor-north", {row["id"] for row in floor["project"]["components"]})
        patch["operations"] = [{"op": "update", "type": "component", "id": "single-door",
                                "values": {"state": "open"}}]
        designer.apply_patch(state, patch)
        items = {item["id"]: item for item in floor["project"]["components"]}
        self.assertEqual(items["single-door"]["state"], "open")
        self.assertEqual(items["single-door"]["wallId"], "corridor-north")
        # Baseline components snapshot remains untouched across edits
        self.assertEqual(floor["baseComponents"], original_base)

    @unittest.skipUnless(shutil.which("pdftoppm"), "Poppler is unavailable")
    def test_pdf_and_its_rendered_png_use_identical_coordinates(self):
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            pdf = folder / "reference.pdf"
            with Image.new("RGB",(320,240),"white") as image:
                image.save(pdf)
            page = designer.page_image(pdf, 1)
            page.save(folder / "reference.png")
            data = {
                "id": "coordinates", "source": {"file": pdf.name, "page": 1},
                "crop": [10,20,page.width-10,page.height-20],
                "components": [
                    {"id":"wall","type":"wall.unknown","a":[100,110],"b":[350,110]},
                    {"id":"opening","type":"door.unknown","wallId":"wall","offset":80,"width":50},
                ],
            }
            parsed_pdf = designer.image_floor(data, folder)
            data["source"] = {"file":"reference.png"}
            parsed_png = designer.image_floor(data, folder)
            self.assertEqual(parsed_pdf["project"]["components"], parsed_png["project"]["components"])

    def test_extended_cad_types_and_symbol_gallery_build(self):
        folder = ROOT / "assets" / "examples"
        data = json.loads((folder / "symbol-gallery-input.json").read_text(encoding="utf-8"))
        floor = designer.image_floor(data["floors"][0], folder)
        items = {item["id"]: item for item in floor["project"]["components"]}
        self.assertEqual(items["w-curtain"]["material"], "glass")
        self.assertEqual(items["col-steel"]["material"], "metal")
        self.assertEqual(items["furn-cluster"]["seats"], 4)
        self.assertEqual(items["furn-table"]["seats"], 6)
        self.assertNotIn("material", items["fac-esc"])
        self.assertNotIn("material", items["fac-void"])
        self.assertNotIn("material", items["furn-bed"])
        # Reject out-of-range seat counts on desk.cluster and furniture.table
        bad = json.loads(json.dumps(data["floors"][0]))
        bad["components"] = [{"id": "bad-cl", "type": "desk.cluster", "center": [200, 200], "width": 80, "depth": 40, "seats": 13}]
        with self.assertRaisesRegex(ValueError, "2–12 seats"):
            designer.image_floor(bad, folder)
        bad["components"] = [{"id": "bad-tb", "type": "furniture.table", "center": [200, 200], "width": 60, "depth": 60, "seats": 1}]
        with self.assertRaisesRegex(ValueError, "2–12 seats"):
            designer.image_floor(bad, folder)

    def test_heatmap_layer_sits_above_furniture_and_below_structure(self):
        editor_html = (ROOT / "assets" / "editor.html").read_text(encoding="utf-8")
        pos_facility = editor_html.index('id="component-facility-layer"')
        pos_furniture = editor_html.index('id="component-furniture-layer"')
        pos_heat = editor_html.index('id="rf-heat-layer"')
        pos_risk = editor_html.index('id="rf-risk-layer"')
        pos_structure = editor_html.index('id="component-structure-layer"')
        self.assertLess(pos_facility, pos_heat)
        self.assertLess(pos_furniture, pos_heat)
        self.assertLess(pos_heat, pos_structure)
        self.assertLess(pos_risk, pos_structure)


if __name__ == "__main__":
    unittest.main()
