"""The component catalogue and project geometry shared by the build and edit commands."""

from json import loads
from math import cos, hypot, isfinite, radians, sin
from pathlib import Path
import re


CATALOG_PATH = Path(__file__).resolve().parents[1] / "assets" / "component-catalog.json"
CATALOG = loads(CATALOG_PATH.read_text(encoding="utf-8"))
VERSION = CATALOG["version"]
TYPES = CATALOG["types"]
BANDS = ("2.4", "5", "6")
MAX_COMPONENTS = 2500
EPSILON = .00025
ID = re.compile(r"[a-zA-Z0-9_-]{1,80}")


def finite(value, field):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        raise ValueError(f"{field} must be a finite number.")
    return value


def positive(value, field):
    value = finite(value, field)
    if value <= EPSILON:
        raise ValueError(f"{field} must be positive.")
    return value


def choice(value, options, field):
    if value not in options:
        raise ValueError(f"Unsupported {field}: {value!r}.")
    return value


def identifier(value, field):
    if not isinstance(value, str) or not ID.fullmatch(value):
        raise ValueError(f"{field} must be a stable ID using up to 80 ASCII letters, digits, hyphens or underscores.")
    return value


def definition(row):
    key = row.get("type")
    if not isinstance(key, str) or key not in TYPES:
        raise ValueError(f"Unsupported component type: {key!r}.")
    return TYPES[key]


def text_value(value, field, limit):
    if not isinstance(value, str) or len(value.strip()) > limit:
        raise ValueError(f"{field} must use at most {limit} characters.")
    return value.strip()


def component_rows(rows):
    if not isinstance(rows, list) or len(rows) > MAX_COMPONENTS:
        raise ValueError(f"A drawing supports up to {MAX_COMPONENTS} components.")
    if not all(isinstance(row, dict) for row in rows):
        raise ValueError("Each component must be an object.")
    return rows


def check_version(version):
    if isinstance(version, bool) or version != VERSION:
        raise ValueError(f"Use component catalogue version {VERSION}.")


def checked_point(value, bounds):
    x, y = finite(value["x"], "x"), finite(value["y"], "y")
    if not (bounds["left"] - EPSILON <= x <= bounds["right"] + EPSILON
            and bounds["top"] - EPSILON <= y <= bounds["bottom"] + EPSILON):
        raise ValueError("A component is outside the drawing boundary.")
    return {"x": x, "y": y}


def rectangle_corners(item):
    angle = radians(item["angle"])
    across, along = cos(angle), sin(angle)
    hw, hd = item["width"] / 2, item["depth"] / 2
    return [
        {"x": item["x"] + x * across - y * along, "y": item["y"] + x * along + y * across}
        for x, y in ((-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd))
    ]


def section_extents(item):
    if item["type"] != "column.round":
        return rectangle_corners(item)
    angle = radians(item["angle"])
    hw, hd = item["width"] / 2, item["depth"] / 2
    half_x = hypot(hw * cos(angle), hd * sin(angle))
    half_y = hypot(hw * sin(angle), hd * cos(angle))
    return [{"x": item["x"] - half_x, "y": item["y"] - half_y},
            {"x": item["x"] + half_x, "y": item["y"] + half_y}]


def rf_fields(row, kind, spec):
    allowed = (spec["material"],) if kind == "wall" else CATALOG["materials"][kind]
    default_mat = spec.get("defaultMaterial")
    fallback = default_mat if default_mat in allowed else allowed[0]
    material = choice(row.get("material", fallback), allowed, "component material")
    loss = row.get("lossDb", {})
    if not isinstance(loss, dict) or any(band not in BANDS for band in loss):
        raise ValueError("Component attenuation must use the 2.4, 5 and 6 GHz bands.")
    losses = {}
    for band in BANDS:
        value = loss.get(band)
        if value is not None and not 0 <= finite(value, "attenuation") <= 80:
            raise ValueError("Component attenuation must be between 0 and 80 dB.")
        losses[band] = value
    return {"material": material, "lossDb": losses}


def facility_detail_lines(lines):
    if not isinstance(lines, list) or len(lines) > 100:
        raise ValueError("Facility detail accepts up to 100 polylines.")
    for line in lines:
        if not isinstance(line, list) or not 2 <= len(line) <= 100:
            raise ValueError("A facility detail polyline needs 2–100 points.")
        for point in line:
            if not isinstance(point, list) or len(point) != 2 or any(
                not 0 <= finite(value, "Facility detail coordinate") <= 1 for value in point
            ):
                raise ValueError("Facility detail points use coordinates between 0 and 1.")
    return lines


def normalize_components(rows, bounds):
    normalized = []
    ids = set()
    walls = {}
    openings = {}
    for row in component_rows(rows):
        spec = definition(row)
        kind = spec["family"]
        key = identifier(row.get("id"), "Component ID")
        if key in ids:
            raise ValueError(f"Duplicate component ID: {key}.")
        ids.add(key)
        item = {
            "id": key,
            "type": row["type"],
            "name": text_value(row.get("name", spec["label"]), "Component name", 64) or spec["label"],
            "status": choice(row.get("status", "assumed"), ("assumed", "confirmed"), "confirmation status"),
            "evidence": text_value(row.get("evidence", ""), "Component evidence", 400),
        }
        if kind not in ("furniture", "facility"):
            item.update(rf_fields(row, kind, spec))
        if kind == "wall":
            a, b = checked_point(row["a"], bounds), checked_point(row["b"], bounds)
            walls[key] = positive(hypot(b["x"] - a["x"], b["y"] - a["y"]), "Wall length")
            thickness = row.get("thickness")
            item.update(a=a, b=b, thickness=None if thickness is None else positive(thickness, "Wall thickness"))
        elif kind in ("door", "window"):
            host = identifier(row.get("wallId"), "Host wall ID")
            width = positive(row["width"], "Opening width")
            offset = finite(row["offset"], "Opening centre")
            item.update(wallId=host, width=width, offset=offset)
            openings.setdefault(host, []).append((offset - width / 2, offset + width / 2, key))
            if kind == "door":
                default_state = "open" if row["type"] == "door.opening" else "unknown"
                states = ("open",) if row["type"] == "door.opening" else ("unknown", "open", "closed")
                item.update(
                    state=choice(row.get("state", default_state), states, "door state"),
                    hinge=choice(row.get("hinge"), (None, "a", "b"), "door hinge"),
                    swing=choice(row.get("swing"), (None, "left", "right"), "door swing direction"),
                )
        else:
            item.update(checked_point(row, bounds))
            item.update(width=positive(row["width"], "Width"), depth=positive(row["depth"], "Depth"),
                        angle=finite(row.get("angle", 0), "Rotation"))
            if abs(item["angle"]) > 360:
                raise ValueError("Rotation must be between -360 and 360 degrees.")
            for point in section_extents(item):
                checked_point(point, bounds)
            if kind == "facility":
                source_detail = row.get("sourceDetail", False)
                if type(source_detail) is not bool:
                    raise ValueError("Facility sourceDetail must be true or false.")
                item["sourceDetail"] = source_detail
                if "detailLines" in row:
                    item["detailLines"] = facility_detail_lines(row["detailLines"])
            seat_spec = spec.get("seats")
            if seat_spec:
                seats = row.get("seats", seat_spec["default"])
                if type(seats) is not int or not seat_spec["min"] <= seats <= seat_spec["max"]:
                    raise ValueError(f"{row['type']} supports {seat_spec['min']}–{seat_spec['max']} seats.")
                item["seats"] = seats
        normalized.append(item)

    for host, intervals in openings.items():
        if host not in walls:
            raise ValueError(f"Opening refers to missing host wall {host!r}.")
        previous_end = 0
        for start, end, key in sorted(intervals):
            if start < -EPSILON or end > walls[host] + EPSILON:
                raise ValueError(f"Opening {key!r} is outside host wall {host!r}.")
            if start < previous_end - EPSILON:
                raise ValueError(f"Opening {key!r} overlaps another opening on {host!r}.")
            previous_end = end
    return normalized


def trace_components(rows, sheet):
    """Convert source pixel coordinates once, before project storage."""
    traced = []
    for row in component_rows(rows):
        result = row.copy()
        kind = definition(row)["family"]
        if kind == "wall":
            result.update(a=sheet.point(row["a"]), b=sheet.point(row["b"]))
            if row.get("thickness") is not None:
                result["thickness"] = finite(row["thickness"], "Wall thickness") * sheet.factor
        elif kind in ("door", "window"):
            result["offset"] = finite(row["offset"], "Opening centre") * sheet.factor
            result["width"] = finite(row["width"], "Opening width") * sheet.factor
        else:
            result.update(sheet.point(row["center"]))
            result["width"] = finite(row["width"], "Width") * sheet.factor
            result["depth"] = finite(row["depth"], "Depth") * sheet.factor
        traced.append(result)
    return normalize_components(traced, sheet.rect(sheet.crop))
