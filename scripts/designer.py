#!/usr/bin/env python3
"""Build and update portable AP Designer planning HTML."""

import argparse
import base64
from copy import deepcopy
from io import BytesIO
from json import dumps, loads
from math import hypot, isfinite
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from uuid import uuid4

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
FORMAT = "ap-designer-project"
COORDS = "source-image-pixels"
ID_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,80}")
HTML_DATA = re.compile(
    r'<script\s+type="application/json"\s+id="ap-designer-data">([\s\S]*?)</script\s*>'
)
MATERIALS = {
    "unknown", "drywall", "brick", "concrete", "glass",
    "woodDoor", "steelDoor", "door", "open", "other",
}
OBJECT_FIELDS = {"ap": "aps", "wire": "wires", "wall": "rfWalls"}


def new_id(prefix):
    return prefix + "-" + uuid4().hex


def checked_id(value, label):
    if not isinstance(value, str) or not ID_PATTERN.fullmatch(value):
        raise ValueError(f"{label} must use 1–80 ASCII letters, digits, hyphens or underscores.")
    return value


def nonempty(value, label, limit=80):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError(f"{label} must contain 1–{limit} characters.")
    return value.strip()


def number(value):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not isfinite(value):
        raise ValueError("A geometric field contains an invalid number.")
    return value


def file_tools(pdf_tool):
    tool = shutil.which(pdf_tool)
    if not tool:
        raise ValueError(f"PDF rendering needs {pdf_tool} on PATH. Use page images if unavailable.")
    return tool


def page_count(path):
    out = subprocess.run([file_tools("pdfinfo"), str(path)], capture_output=True, check=True)
    pages = re.search(rb"^Pages:\s*(\d+)", out.stdout, re.M)
    if not pages:
        raise ValueError(f"Could not read PDF page count for {path.name}.")
    return int(pages.group(1))


def page_image(path, page=None):
    if path.suffix.lower() == ".pdf":
        if not isinstance(page, int) or not 1 <= page <= 10000:
            raise ValueError("PDF page must be a valid 1-based page number.")
        with TemporaryDirectory(prefix="ap-designer-pdf-") as temp:
            output = Path(temp) / "page"
            subprocess.run([
                file_tools("pdftoppm"), "-f", str(page), "-l", str(page),
                "-scale-to", "2600", "-png", "-singlefile", str(path), str(output)
            ], capture_output=True, check=True)
            with Image.open(output.with_suffix(".png")) as image:
                return image.convert("RGB")
    if page is not None:
        raise ValueError("Page numbers are supported for PDF inputs.")
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert("RGB")


def image_payload(image):
    image.thumbnail((3000, 3000), Image.Resampling.LANCZOS)
    data = BytesIO()
    image.save(data, format="PNG", optimize=True)
    mime = "png"
    if data.tell() > 2_500_000:
        data = BytesIO()
        image.save(data, format="JPEG", quality=92, subsampling=0, optimize=True)
        mime = "jpeg"
    encoded = base64.b64encode(data.getvalue()).decode("ascii")
    return f"data:image/{mime};base64,{encoded}"


class Sheet:
    """Turn source page pixels into a consistent editor coordinate system."""

    def __init__(self, image, crop=None):
        self.crop = tuple(map(number, crop or [0, 0, image.width, image.height]))
        lx, ty, rx, by = self.crop
        if not (0 <= lx < rx <= image.width and 0 <= ty < by <= image.height):
            raise ValueError("Crop rectangle must fit inside the source page.")
        if any(int(x) != x for x in self.crop):
            raise ValueError("Crop coordinates must be whole source pixels.")
        self.image = image.crop(self.crop)
        self.factor = min(810 / self.image.width, 605 / self.image.height)
        self.x, self.y = 18, 16
        self.width, self.height = self.image.width * self.factor, self.image.height * self.factor
        if min(self.width, self.height) < 25:
            raise ValueError("The selected area is too narrow to use as a floor plan.")

    def point(self, value):
        x, y = map(number, value)
        lx, ty, rx, by = self.crop
        if not (lx <= x <= rx and ty <= y <= by):
            raise ValueError(f"Point {x}, {y} is outside the selected floor plan.")
        return {
            "x": round(self.x + (x - lx) * self.factor, 4),
            "y": round(self.y + (y - ty) * self.factor, 4),
        }

    def rect(self, value):
        x1, y1, x2, y2 = map(number, value)
        if x1 >= x2 or y1 >= y2:
            raise ValueError("Rectangle requires left < right and top < bottom.")
        a, b = self.point((x1,y1)), self.point((x2,y2))
        return dict(left=a["x"], top=a["y"], right=b["x"], bottom=b["y"])

    def calibrate(self, scale):
        if scale is None:
            return None
        a, b = self.point(scale["a"]), self.point(scale["b"])
        dx, dy = a["x"] - b["x"], a["y"] - b["y"]
        if hypot(dx, dy) < 2:
            raise ValueError("Choose two distinct, usable reference points.")
        ratio = number(scale["metres"]) / hypot(dx, dy)
        if not .001 <= ratio <= 5:
            raise ValueError("Check the reference distance. Expected .001–5 metres per editor pixel.")
        return ratio

    def room(self, row, index):
        points = [self.point(pair) for pair in row["outline"]]
        if not 3 <= len(points) <= 100:
            raise ValueError("Room outline needs 3–100 vertices.")
        if "label" in row:
            anchor = self.point(row["label"])
        else:
            anchor = {key:sum(p[key] for p in points)/len(points) for key in ("x", "y")}
        return dict(
            id=checked_id(row.get("id", f"room-{index}"), "Room ID"),
            name=nonempty(row["name"], "Room name"),kind=nonempty(row.get("kind", "区域"), "Room category", 40),
            note=str(row.get("note", ""))[:500],
            shape=" ".join(f'{p["x"]},{p["y"]}' for p in points),
            **anchor,
        )

    def wall(self, row, index):
        material = row.get("material", "unknown")
        if material not in MATERIALS:
            raise ValueError(f"Unknown wall material {material!r}.")
        a,b = self.point(row["a"]),self.point(row["b"])
        if a == b:
            raise ValueError("A wall needs two distinct endpoints.")
        return dict(
            id=checked_id(row.get("id", f"wall-{index}"), "Wall ID"),
            name=nonempty(row.get("name", f"墙段 {index}"), "Wall name"),
            a=a,b=b,material=material,status="assumed",note=str(row.get("note", ""))[:400],
            lossDb={band:row.get("lossDb", {}).get(band) for band in ("2.4","5","6")},
        )


def image_floor(data, root):
    source = data["source"]
    path = (root / source["file"]).resolve()
    sheet = Sheet(page_image(path, source.get("page")), data.get("crop"))
    identifier = checked_id(data.get("id") or new_id("floor"), "Floor ID")
    bounds = sheet.rect(sheet.crop)
    rooms = [sheet.room(room, n) for n,room in enumerate(data.get("rooms", []),1)]
    walls = [sheet.wall(wall, n) for n,wall in enumerate(data.get("walls", []),1)]
    for features, name in ((rooms,"Room"),(walls,"Wall")):
        if len(features)>500 or len(set(r["id"] for r in features))!=len(features):
            raise ValueError(f"{name} IDs must be unique and each floor supports at most 500.")
    ratio = sheet.calibrate(data.get("scale"))
    return dict(
        id=identifier,name=nonempty(data.get("name",path.stem),"Floor name"),
        frame=dict(x=0,y=0,width=sheet.width+36,height=sheet.height+78),
        bounds=bounds, footprint=sheet.rect(data.get("coverage",sheet.crop)),
        excluded=[list(sheet.rect(box).values()) for box in data.get("exclude",[])],
        source=dict(x=sheet.x,y=sheet.y,width=sheet.width,height=sheet.height,href=image_payload(sheet.image)),
        rooms=rooms,walls=walls,metresPerPixel=ratio,redraw=data.get("redraw") is True and bool(walls),
        project=dict(schemaVersion=5,planId=identifier,coordinateSystem=COORDS,scaleCalibrated=ratio is not None,
                     aps=[],wires=[],rfWalls=walls),
    )


def default_floors(paths):
    for entry in paths:
        path=Path(entry).resolve()
        if path.suffix.lower()==".pdf":
            for page in range(1, page_count(path)+1):
                yield {"name":f"{path.stem} · 第 {page} 页","source":{"file":str(path),"page":page}}
        else:
            yield {"name":path.stem,"source":{"file":str(path)}}


def validate_floors(floors):
    if not 1 <= len(floors) <= 30:
        raise ValueError("Use between 1 and 30 floor plans per HTML file.")
    ids=[checked_id(f["id"], "Floor ID") for f in floors]
    if len(ids)!=len(set(ids)):
        raise ValueError("Floor IDs must be unique.")


def build_project(args):
    manifest={}
    root=Path.cwd()
    if args.manifest:
        manifest=loads(args.manifest.read_text(encoding="utf-8-sig"))
        if manifest.get("version")!=1:
            raise ValueError("Use input manifest version 1.")
        root=args.manifest.resolve().parent
    definitions=[*manifest.get("floors",[]), *default_floors(args.inputs)]
    if not 1 <= len(definitions) <= 30:
        raise ValueError("Supply between 1 and 30 input floor plans.")
    floors=[image_floor(row,root) for row in definitions]
    validate_floors(floors)
    return dict(kind=FORMAT,schemaVersion=1,documentId=new_id("project"),
                title=nonempty(args.name or manifest.get("title") or "AP 规划","Project title",120),
                activeFloorId=floors[0]["id"],floors=floors)


def load_project(source):
    raw=source.read_text(encoding="utf-8-sig")
    match=HTML_DATA.search(raw) if source.suffix.lower() in (".html",".htm") else None
    state=loads(match[1] if match else raw)
    if state.get("kind")!=FORMAT or state.get("schemaVersion")!=1:
        raise ValueError("Expected an AP Designer HTML or full project JSON.")
    validate_floors(state["floors"])
    return state


def write_project(state, output):
    if output.suffix.lower() not in (".html",".htm"):
        raise ValueError("Output path must use the .html extension.")
    layout=(ASSETS/"planner.html").read_text(encoding="utf-8")
    editor=base64.b64encode((ASSETS/"editor.html").read_bytes()).decode("ascii")
    runtime=(ASSETS/"planner.js").read_text(encoding="utf-8")
    payload=dumps(state,ensure_ascii=False,separators=(",",":")).replace("<",r"\u003c")
    values={"%%PROJECT%%":payload,"%%EDITOR%%":editor,"%%APP%%":runtime}
    html=re.sub(r"%%(?:PROJECT|EDITOR|APP)%%",lambda m:values[m[0]],layout)
    with output.open("x",encoding="utf-8") as stream:
        stream.write(html)
    print(output.resolve())


def merge(base, override):
    combined=deepcopy(base)
    for key,value in override.items():
        if isinstance(value,dict) and isinstance(combined.get(key),dict):
            combined[key]=merge(combined[key],value)
        else:
            combined[key]=value
    return combined


def apply_patch(state, patch):
    if patch.get("schemaVersion")!=1:
        raise ValueError("Use edit patch schemaVersion 1.")
    identifier=checked_id(patch["floorId"],"Floor ID")
    floor=next((row for row in state["floors"] if row["id"]==identifier),None)
    if floor is None:
        raise ValueError(f"Floor ID {identifier!r} does not exist.")
    project=floor["project"]
    for change in patch["operations"]:
        kind,op=change["type"],change["op"]
        if kind not in OBJECT_FIELDS or op not in ("add","update","remove"):
            raise ValueError("Use add, update or remove for ap, wire or wall.")
        field=OBJECT_FIELDS[kind]
        items=project.setdefault(field,[])
        target=checked_id(change["id"],"Object ID")
        pos=next((i for i,item in enumerate(items) if item["id"]==target),None)
        if op=="add" and pos is not None or op!="add" and pos is None:
            raise ValueError(f"Object {target!r} is already present or missing for {op}.")
        if op=="remove":
            item=items.pop(pos)
            if kind=="ap":
                for wire in project["wires"]:
                    wire["points"]=[
                        {"x":item["x"],"y":item["y"]} if p.get("apId")==target else p for p in wire["points"]
                    ]
                rf=project.get("rfSettings",{})
                if rf.get("apId")==target:
                    rf["apId"]=""
            continue
        values=change["values"]
        if not isinstance(values,dict) or "id" in values:
            raise ValueError("The values object cannot change the target object ID.")
        defaults=dict(id=target,name=target,type="",note="")
        if kind=="wire":
            defaults["style"]="solid"
        if kind=="wall":
            defaults.update(material="unknown",status="assumed")
        item=merge(defaults if pos is None else items[pos],values)
        if pos is None:
            items.append(item)
        else:
            items[pos]=item
    validate_objects(floor)
    state["activeFloorId"]=identifier
    state["documentId"]=new_id("project")
    return state


def validate_objects(floor):
    project=floor["project"]
    bounds=floor["bounds"]

    def check_point(point):
        x,y=number(point["x"]),number(point["y"])
        if not (bounds["left"]<=x<=bounds["right"] and bounds["top"]<=y<=bounds["bottom"]):
            raise ValueError("Edited object lies outside the drawing boundary.")

    ids=[item["id"] for field in ("aps","wires") for item in project[field]]
    if len(ids)!=len(set(ids)):
        raise ValueError("AP and wire IDs must be unique within a floor.")
    ap_ids={item["id"] for item in project["aps"]}
    for ap in project["aps"]:
        nonempty(ap["name"],"AP name",64)
        check_point(ap)
    for wire in project["wires"]:
        nonempty(wire["name"],"Wire name",64)
        points=wire["points"]
        if not 2<=len(points)<=500 or wire["style"] not in ("solid","dashed"):
            raise ValueError("Wire points or style are invalid.")
        for i,point in enumerate(points):
            check_point(point)
            if "apId" in point and (i not in (0,len(points)-1) or point["apId"] not in ap_ids):
                raise ValueError("Wire anchor must point to an AP on the same floor.")
    for wall in project.get("rfWalls",[]):
        check_point(wall["a"])
        check_point(wall["b"])
        if wall["material"] not in MATERIALS or wall["a"]==wall["b"]:
            raise ValueError("Invalid wall material or endpoints.")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    commands=parser.add_subparsers(dest="mode",required=True)
    build=commands.add_parser("build",help="Build from one or more images, PDFs or a floor manifest.")
    build.add_argument("inputs",nargs="*")
    build.add_argument("--manifest",type=Path)
    build.add_argument("--name")
    build.add_argument("-o","--output",type=Path,required=True)
    inspect=commands.add_parser("page",help="Render the given PDF page with the exact pixel coordinates used by build.")
    inspect.add_argument("pdf",type=Path)
    inspect.add_argument("--page",type=int,required=True)
    inspect.add_argument("-o","--output",type=Path,required=True)
    inventory=commands.add_parser("list",help="Show floor IDs, bounds, existing objects, and calibration.")
    inventory.add_argument("project",type=Path)
    edit=commands.add_parser("edit",help="Apply a floor-scoped object edit to a saved project.")
    edit.add_argument("project",type=Path)
    edit.add_argument("--patch",type=Path,required=True)
    edit.add_argument("-o","--output",type=Path,required=True)
    args=parser.parse_args()

    try:
        if args.mode=="build":
            write_project(build_project(args),args.output)
        elif args.mode=="page":
            with args.output.open("xb") as output:
                page_image(args.pdf.resolve(),args.page).save(output,format="PNG")
        elif args.mode=="list":
            state=load_project(args.project)
            print(dumps([{"floorId":f["id"],"name":f["name"],"bounds":f["bounds"],
                          "scaleCalibrated":f["project"].get("scaleCalibrated"),"aps":f["project"]["aps"],
                          "wires":f["project"]["wires"]} for f in state["floors"]],ensure_ascii=True,indent=2))
        elif args.mode=="edit":
            state=apply_patch(load_project(args.project),loads(args.patch.read_text(encoding="utf-8-sig")))
            write_project(state,args.output)
    except (ValueError, TypeError, KeyError, OSError, subprocess.CalledProcessError) as exc:
        parser.exit(1,f"AP Designer: {exc}\n")


if __name__=="__main__":
    main()
