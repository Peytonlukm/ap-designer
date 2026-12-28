import sys
import unittest
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import designer
import radio_model


class Radios(unittest.TestCase):
    def setUp(self):
        self.radio = dict(mode="conductedMw", txMw=20, gainDbi=6, pattern="directional",
                          azimuthDeg=90, primaryChannel=36, widthMHz=80, centerChannel=42)
        ap = dict(id="a", name="AP-01", point=[100, 100],
                  rf=dict(presetId="aruba-ap635", heightM=3, radios={"5": self.radio}))
        floor = designer.image_floor(dict(id="f", source=dict(file="demo-4.png"), aps=[ap]),
                                     ROOT / "assets" / "examples")
        self.state = dict(floors=[floor])
        self.project = floor["project"]

    def update(self, **rf):
        operation = dict(op="update", type="ap", id="a", values=dict(rf=rf))
        designer.apply_patch(self.state, dict(schemaVersion=1, floorId="f", operations=[operation]))
        return self.state["floors"][0]["project"]["aps"][0]

    def test_manifest_and_partial_edits(self):
        ap = self.project["aps"][0]
        self.assertEqual(ap["type"], "AP-635")
        self.assertEqual(ap["rf"]["radios"]["5"]["txMw"], 20)
        radio = self.update(radios={"5": {"primaryChannel": 149}})["rf"]["radios"]["5"]
        self.assertIsNone(radio["centerChannel"])
        self.assertEqual(radio["channelMode"], "manual")
        self.assertEqual(radio["azimuthDeg"], 90)
        ap = self.update(presetId="meraki-mr46")
        self.assertEqual(ap["rf"]["heightM"], 3)
        self.assertEqual(ap["rf"]["radios"]["5"]["primaryChannel"], 149)
        self.assertNotIn("txMw", ap["rf"]["radios"]["5"])
        self.assertEqual(ap["type"], radio_model.PRESETS["meraki-mr46"]["model"])

    def test_effective_power_ignores_inactive_inputs(self):
        self.assertEqual(radio_model.effective_eirp({}, 5)["5"], 17)
        self.assertEqual(radio_model.effective_eirp({"rf": {"presetId": "aruba-ap635"}}, 5)["5"], 20)
        for mode, values, expected in [
            ("backoff", {"referenceDbm": 20, "backoffDb": 7}, 18),
            ("conducted", {"txDbm": 15}, 20),
            ("conductedMw", {"txMw": 20}, 18.0103),
            ("eirpMw", {"eirpMw": 100}, 20),
            ("backoff", {}, None),
        ]:
            radio = dict(enabled=True, mode=mode, eirpDbm=17, gainDbi=6, feederLossDb=1, **values)
            ap = {"rf": {"radios": {"5": radio}}}
            self.assertEqual(radio_model.effective_eirp(ap, 5)["5"], expected)

    def test_cw9172i_shared_preset_uses_planning_power(self):
        entry = radio_model.PRESETS["cisco-cw9172i"]
        self.assertEqual(entry["bands"], ["2.4", "5", "6"])
        self.assertEqual(entry["peak"], [4, 5, 6])
        ap = self.update(presetId=entry["id"])
        self.assertEqual(ap["type"], "CW9172I")
        self.assertEqual(radio_model.effective_eirp(ap, 5), {"2.4": 16, "5": 20, "6": None})

    def test_invalid_edits_are_atomic(self):
        original = deepcopy(self.state)
        for patch in (dict(txMw=0), dict(txMw=True), dict(pattern="bad"), dict(downtiltDeg=92),
                      dict(horizontalBeamwidthDeg=0), dict(eirpMw=float("nan")), dict(primaryChannel=1),
                      dict(centerChannel=40), dict(sources=[dict(url="javascript:void(0)")])):
            with self.assertRaises(ValueError):
                self.update(radios={"5": patch})
            self.assertEqual(self.state, original)

    def test_new_ap_keeps_preset_overrides_and_does_not_mutate_patch(self):
        radio = dict(mode="backoff", referenceDbm=18, backoffDb=4)
        values = dict(x=100, y=100, rf=dict(presetId="aruba-ap635", radios={"5": radio}))
        operation = dict(op="add", type="ap", id="b", values=values)
        patch = dict(schemaVersion=1, floorId="f", operations=[operation])
        original = deepcopy(patch)
        designer.apply_patch(self.state, patch)
        added = self.state["floors"][0]["project"]["aps"][-1]
        self.assertEqual(added["rf"]["radios"]["5"], radio)
        self.assertEqual(patch, original)
