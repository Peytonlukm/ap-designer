"""AP manifest and incremental radio edits for the offline editor."""

from copy import deepcopy
import json
import math
from pathlib import Path
from urllib.parse import urlsplit


CATALOG = json.loads((Path(__file__).resolve().parents[1] / "assets" / "ap-catalog.json").read_text(encoding="utf-8"))
PRESETS = {entry["id"]: entry for entry in CATALOG["entries"]}
BANDS = {"2.4": (2400, 2500), "5": (4900, 5924), "6": (5925, 7125)}
CHANNEL_KEYS = ("primaryChannel", "widthMHz", "centerChannel")
LIMITS = {
    "eirpDbm": (-30, 65), "eirpMw": (.001, 3162277.66017),
    "txDbm": (-30, 60), "txMw": (.001, 1000000),
    "referenceDbm": (-30, 60), "backoffDb": (0, 60),
    "gainDbi": (-20, 40), "feederLossDb": (0, 40), "maxTxDbm": (0, 60),
    "azimuthDeg": (0, 360), "downtiltDeg": (-90, 90),
    "horizontalBeamwidthDeg": (1, 360), "verticalBeamwidthDeg": (1, 180),
    "maxAttenuationDb": (0, 60),
}
CHOICES = {
    "mode": ("eirp", "eirpMw", "conducted", "conductedMw", "backoff"),
    "pattern": ("omni", "directional"),
    "status": ("assumed", "confirmed"),
    "channelMode": ("manual", "auto"),
}


def check_number(key, value, limits):
    if value is None:
        return
    if type(value) not in (int, float) or not limits[0] <= value <= limits[1] or not math.isfinite(value):
        raise ValueError(f"{key} must be a number between {limits[0]} and {limits[1]}.")


def effective_eirp(ap, schema_version):
    """Resolve stored inputs for the CLI without changing the editable radio settings."""
    rf = ap.get("rf") or {}
    preset = PRESETS.get(rf.get("presetId"))
    generic = schema_version == 5 and not preset and "radios" not in rf
    result = {}
    for band in BANDS:
        radio = rf.get("radios", {}).get(band, {})
        gain = power = None
        enabled = False
        if preset and band in preset["bands"]:
            index = preset["bands"].index(band)
            gain = preset.get("equivalent", preset["peak"])[index]
            power = CATALOG["defaultEirp"][band]
            enabled = band != "6"
        elif generic:
            power = CATALOG["genericEirp"].get(band)
            enabled = power is not None
        if not radio.get("enabled", enabled):
            result[band] = None
            continue
        mode = radio.get("mode", "eirp")
        if mode == "eirp":
            power = radio.get("eirpDbm", power)
        elif mode == "eirpMw":
            mw = radio.get("eirpMw")
            power = 10 * math.log10(mw) if mw else None
        else:
            tx = radio.get("txDbm")
            if mode == "conductedMw":
                mw = radio.get("txMw")
                tx = 10 * math.log10(mw) if mw else None
            elif mode == "backoff":
                ref, reduction = radio.get("referenceDbm"), radio.get("backoffDb")
                tx = ref - reduction if ref is not None and reduction is not None else None
            gain = radio.get("gainDbi", gain)
            loss = radio.get("feederLossDb") or 0
            power = tx + gain - loss if tx is not None and gain is not None else None
        result[band] = round(power, 4) if power is not None else None
    return result


def check_channel(band, radio):
    primary, width, center = (radio.get(k) for k in CHANNEL_KEYS)
    for key in ("primaryChannel", "centerChannel"):
        value = radio.get(key)
        if value is not None and (type(value) is not int or not 1 <= value <= 233):
            raise ValueError(f"Invalid {key}.")
    valid_widths = {"2.4": (20, 40), "5": (20, 40, 80, 160), "6": (20, 40, 80, 160, 320)}
    if width is not None and width not in valid_widths[band]:
        raise ValueError(f"Invalid {band} GHz widthMHz.")
    if primary is None:
        return
    if band == "2.4":
        valid = primary <= 14
        centers = [c for c in (primary-2, primary+2) if 3 <= c <= 11]
    else:
        starts_5 = {40: [36,44,52,60,100,108,116,124,132,140,149,157,165,173],
                    80: [36,52,100,116,132,149,165], 160: [36,100,149]}
        if band == "5":
            valid = any(primary in (start, start+4) for start in starts_5[40])
        else:
            valid = primary == 2 or primary % 4 == 1
        centers = []
        if width and width > 20:
            span = int(width / 5) - 4
            starts = starts_5[width] if band == "5" else range(1, 234-span, 32 if width == 320 else span+4)
            centers = [start + span//2 for start in starts if primary in range(start, start+span+1, 4)]
    if width == 20:
        centers = [primary]
    if not valid or (width and (not centers or (center is not None and center not in centers))):
        raise ValueError(f"Incompatible {band} GHz primaryChannel, widthMHz or centerChannel.")


def validate_rf(rf):
    if not isinstance(rf, dict) or not isinstance(rf.get("radios", {}), dict):
        raise ValueError("AP rf and radios must be objects.")
    if not isinstance(rf.get("presetId", ""), str) or (rf.get("presetId") and rf["presetId"] not in PRESETS):
        raise ValueError(f"Unknown AP preset {rf['presetId']!r}.")
    check_number("heightM", rf.get("heightM"), (.2, 20))
    for band, radio in rf.get("radios", {}).items():
        if band not in BANDS or not isinstance(radio, dict):
            raise ValueError(f"Invalid radio for band {band!r}.")
        if "enabled" in radio and not isinstance(radio["enabled"], bool):
            raise ValueError("enabled must be a boolean.")
        check_number("frequencyMHz", radio.get("frequencyMHz"), BANDS[band])
        for key, limits in LIMITS.items():
            check_number(key, radio.get(key), limits)
        for key, choices in CHOICES.items():
            if key in radio and radio[key] not in choices:
                raise ValueError(f"{key} must be one of {choices}.")
        check_channel(band, radio)
        for key, limit in (("note", 360), ("antenna", 100)):
            if not isinstance(radio.get(key, ""), str) or len(radio.get(key, "")) > limit:
                raise ValueError(f"Invalid {key}.")
        sources = radio.get("sources", [])
        if not isinstance(sources, list) or len(sources) > 12:
            raise ValueError("Expected at most 12 radio sources.")
        for source in sources:
            url = source.get("url") if isinstance(source, dict) else None
            if not isinstance(url, str) or len(url) > 500:
                raise ValueError("Expected a radio source URL.")
            parsed = urlsplit(url)
            if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username is not None:
                raise ValueError("Invalid radio source URL.")
            for key, limit in (("label", 100), ("conditions", 360), ("checkedOn", 35)):
                text = source.get(key, "")
                if not isinstance(text, str) or len(text) > limit:
                    raise ValueError(f"Invalid radio source {key}.")
            fields = source.get("fields", [])
            if not isinstance(fields, list) or len(fields) > 20 or any(
                not isinstance(field, str) or len(field) > 50 for field in fields
            ):
                raise ValueError("Invalid radio source fields.")


def update_ap(previous, item, changes):
    """Preserve prior settings for partial edits, except when switching device presets."""
    if "rf" not in changes:
        return
    patch = changes["rf"]
    validate_rf(patch)
    old_rf = previous.get("rf") or {}
    rf = item["rf"]
    preset = PRESETS.get(rf.get("presetId"))
    switching = preset and rf["presetId"] != old_rf.get("presetId")
    if switching:
        if "type" not in changes:
            item["type"] = preset["model"]
        rf["radios"] = {}
        for band, prior in old_rf.get("radios", {}).items():
            rf["radios"][band] = {k: prior[k] for k in (*CHANNEL_KEYS, "channelMode") if k in prior}
    if not preset and not old_rf.get("radios") and not old_rf.get("presetId"):
        for band, power in CATALOG["genericEirp"].items():
            defaults = {"enabled": True, "eirpDbm": power}
            defaults.update(rf.setdefault("radios", {}).get(band, {}))
            rf["radios"][band] = defaults
    for band, values in patch.get("radios", {}).items():
        radio = rf.setdefault("radios", {}).setdefault(band, {})
        prior = old_rf.get("radios", {}).get(band, {})
        if any(k in values for k in CHANNEL_KEYS):
            radio["channelMode"] = values.get("channelMode", "manual")
            if any(k in values and values[k] != prior.get(k) for k in CHANNEL_KEYS[:2]):
                radio["centerChannel"] = None
        radio.update(deepcopy(values))
    validate_rf(rf)
