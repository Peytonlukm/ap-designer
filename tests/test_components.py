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
            recovered = designer.load_project(path)
        self.assertEqual(recovered["floors"][0]["project"]["components"], floor["project"]["components"])

    def test_cli_component_patch_is_atomic(self):
        folder = ROOT / "assets" / "examples"
        data = json.loads((folder / "component-input.json").read_text(encoding="utf-8"))
        floor = designer.image_floor(data["floors"][0], folder)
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


if __name__ == "__main__":
    unittest.main()
