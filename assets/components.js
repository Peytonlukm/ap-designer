function createComponentModel(catalog) {
  "use strict";

  const {types, materials, version} = catalog;
  const bands = ["2.4", "5", "6"];
  const epsilon = .00025;
  const maxCount = 2500;
  const family = item => types[item.type].family;
  const attached = item => ["door", "window"].includes(family(item));
  const hinged = item => ["door.single","door.double"].includes(item.type);
  const rfComponent = item => !["facility","furniture"].includes(family(item));
  const optionsFor = item => family(item) === "wall" ? [types[item.type].material] : materials[family(item)];
  const point = (x, y) => ({x, y});

  function needsReview(item) {
    const kind=family(item);
    if (item.status==="assumed") return true;
    if (!rfComponent(item) || item.type==="door.opening") return false;
    return item.material==="unknown" || item.type==="door.unknown" ||
      (kind==="door" && (item.state==="unknown" || (hinged(item) && !item.swing) || (item.type==="door.single" && !item.hinge)));
  }

  function finite(value, label) {
    if (!Number.isFinite(value)) throw new Error(label + "须为有效数字。");
    return value;
  }

  function positive(value, label) {
    if (finite(value, label) <= epsilon) throw new Error(label + "须大于零。");
    return value;
  }

  function choice(value, allowed, label) {
    if (!allowed.includes(value)) throw new Error(label + "无效。");
    return value;
  }

  function identifier(value, label) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) throw new Error(label + "无效。");
    return value;
  }

  function labelText(value, label, max) {
    if (typeof value !== "string" || value.trim().length > max) throw new Error(label + "格式无效。");
    return value.trim();
  }

  function checkedPoint(value, bounds) {
    const x = finite(value?.x, "横坐标"), y = finite(value?.y, "纵坐标");
    if (x < bounds.left - epsilon || x > bounds.right + epsilon ||
        y < bounds.top - epsilon || y > bounds.bottom + epsilon)
      throw new Error("组件超出图纸边界。");
    return point(x, y);
  }

  function basis(wall) {
    const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y;
    const length = Math.hypot(dx, dy);
    return {length, cos:dx / length, sin:dy / length, angle:Math.atan2(dy, dx) * 180 / Math.PI};
  }

  function along(wall, station, axes = basis(wall)) {
    return point(wall.a.x + station * axes.cos, wall.a.y + station * axes.sin);
  }

  function station(wall, p) {
    const {cos, sin} = basis(wall);
    return (p.x - wall.a.x) * cos + (p.y - wall.a.y) * sin;
  }

  function sectionGeometry(item) {
    const angle = item.angle * Math.PI / 180;
    return {x:item.x, y:item.y, hw:item.width / 2, hd:item.depth / 2, cos:Math.cos(angle), sin:Math.sin(angle),
      round:item.type==="column.round"};
  }

  function sectionExtents(section) {
    const {x, y, hw, hd, cos, sin, round} = section;
    if (round) {
      const halfX=Math.hypot(hw*cos,hd*sin), halfY=Math.hypot(hw*sin,hd*cos);
      return [point(x-halfX,y-halfY),point(x+halfX,y+halfY)];
    }
    return [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([u,v]) => point(x+u*cos-v*sin, y+u*sin+v*cos));
  }

  function rfFields(row) {
    const spec = types[row.type];
    const allowed = optionsFor(row);
    const defaultMat = spec.defaultMaterial && allowed.includes(spec.defaultMaterial) ? spec.defaultMaterial : allowed[0];
    const material = choice(row.material ?? defaultMat, allowed, "组件材质");
    const losses = row.lossDb === undefined ? {} : row.lossDb;
    if (!losses || typeof losses !== "object" || Array.isArray(losses) || Object.keys(losses).some(b => !bands.includes(b)))
      throw new Error("衰减字段须使用 2.4、5、6 GHz。");
    const lossDb = Object.fromEntries(bands.map(band => {
      const value = losses[band] ?? null;
      if (value !== null && (finite(value, "衰减") < 0 || value > 80)) throw new Error("衰减须在 0 至 80 dB。");
      return [band, value];
    }));
    return {material, lossDb};
  }

  function facilityDetailLines(lines) {
    if (!Array.isArray(lines) || lines.length > 100) throw new Error("设施线稿须在 100 条折线以内。");
    return lines.map(line => {
      if (!Array.isArray(line) || line.length < 2 || line.length > 100) throw new Error("设施折线须有 2 至 100 个点。");
      return line.map(p => {
        if (!Array.isArray(p) || p.length !== 2 || p.some(value=>!Number.isFinite(value)||value<0||value>1))
          throw new Error("设施线稿点坐标须在 0 和 1 之间。");
        return [p[0],p[1]];
      });
    });
  }

  function normalize(rows, bounds, inputVersion = version) {
    if (inputVersion !== version) throw new Error("组件目录版本不兼容。");
    if (!Array.isArray(rows) || rows.length > maxCount) throw new Error("组件数量或格式无效。");
    const seen = new Set();
    const walls = new Map(), openings = new Map();
    const normalized = rows.map(row => {
      if (!row || typeof row !== "object" || typeof row.type !== "string" || !Object.hasOwn(types,row.type))
        throw new Error("无法识别的组件类型。");
      const spec = types[row.type], kind = spec.family;
      const id = identifier(row.id, "组件标识");
      if (seen.has(id)) throw new Error("重复的组件标识：" + id);
      seen.add(id);
      const item = {id, type:row.type, name:labelText(row.name ?? spec.label,"组件名称",64)||spec.label,
        status:choice(row.status ?? "assumed",["assumed","confirmed"],"确认状态"),
        evidence:labelText(row.evidence ?? "","组件依据",400)};
      if (rfComponent(item)) Object.assign(item, rfFields(row));
      if (kind === "wall") {
        item.a = checkedPoint(row.a,bounds);
        item.b = checkedPoint(row.b,bounds);
        walls.set(id,positive(basis(item).length,"墙长"));
        item.thickness = row.thickness == null ? null : positive(row.thickness,"墙厚");
      } else if (attached(item)) {
        item.wallId = identifier(row.wallId,"宿主墙标识");
        item.offset = finite(row.offset,"沿墙中心距");
        item.width = positive(row.width,"开口宽度");
        if (!openings.has(item.wallId)) openings.set(item.wallId,[]);
        openings.get(item.wallId).push(item);
        if (kind === "door") {
          const doorway = item.type === "door.opening";
          item.state = choice(row.state ?? (doorway ? "open" : "unknown"),
            doorway ? ["open"] : ["unknown","open","closed"],"门状态");
          item.hinge = choice(row.hinge ?? null,[null,"a","b"],"合页端");
          item.swing = choice(row.swing ?? null,[null,"left","right"],"开启侧");
        }
      } else {
        Object.assign(item,checkedPoint(row,bounds),{
          width:positive(row.width,"宽度"), depth:positive(row.depth,"进深"), angle:finite(row.angle ?? 0,"朝向")});
        if (Math.abs(item.angle)>360) throw new Error("朝向须在 -360° 至 360°。");
        for (const p of sectionExtents(sectionGeometry(item))) checkedPoint(p,bounds);
        if (kind==="facility") {
          item.sourceDetail=row.sourceDetail===undefined?false:row.sourceDetail;
          if (typeof item.sourceDetail!=="boolean") throw new Error("保留原图线稿选项无效。");
          if (Object.hasOwn(row,"detailLines")) item.detailLines=facilityDetailLines(row.detailLines);
        }
        if (spec.seats) {
          item.seats = row.seats ?? spec.seats.default;
          if (!Number.isInteger(item.seats) || item.seats < spec.seats.min || item.seats > spec.seats.max)
            throw new Error(spec.label + "须有 " + spec.seats.min + " 至 " + spec.seats.max + " 个座位。");
        }
      }
      return item;
    });

    for (const [host, members] of openings) {
      const length = walls.get(host);
      if (length === undefined) throw new Error("找不到开口的宿主墙：" + host);
      let previousEnd = 0;
      for (const member of members.sort((a,b)=>startOf(a)-startOf(b))) {
        const start = startOf(member), end = endOf(member);
        if (start < -epsilon || end > length + epsilon) throw new Error(member.name + "超出宿主墙。");
        if (start < previousEnd - epsilon) throw new Error(member.name + "与同一面墙上的开口重叠。");
        previousEnd = end;
      }
    }
    return normalized;
  }

  const startOf = item => item.offset - item.width / 2;
  const endOf = item => item.offset + item.width / 2;
  const cache = new WeakMap();

  function plan(items) {
    if (cache.has(items)) return cache.get(items);
    const walls = new Map(), openings = new Map(), obstacles = [];
    for (const item of items) {
      if (family(item) === "wall") walls.set(item.id,{item,axes:basis(item),members:[],spans:[]});
    }
    for (const item of items) {
      if (attached(item)) walls.get(item.wallId).members.push(item);
      if (family(item) === "column") {
        const section = sectionGeometry(item);
        obstacles.push({...item,componentId:item.id,section,outline:sectionExtents(section)});
      }
    }
    for (const wall of walls.values()) {
      const {item,axes} = wall;
      let cursor = 0;
      const members = wall.members.sort((a,b) => startOf(a)-startOf(b));
      function addSpan(start, end) {
        if (end - start <= epsilon) return;
        const span = {a:along(item,start,axes), b:along(item,end,axes)};
        wall.spans.push(span);
        obstacles.push({...item,...span,componentId:item.id,id:item.id + ":" + wall.spans.length});
      }
      for (const member of members) {
        const start = Math.max(cursor,startOf(member));
        const end = Math.min(axes.length,endOf(member));
        addSpan(cursor,start);
        const placement = {a:along(item,start,axes), b:along(item,end,axes), angle:axes.angle, thickness:item.thickness};
        openings.set(member.id,placement);
        if (family(member) === "window" || member.state !== "open") {
          const material = member.state === "unknown" ? "unknown" : member.material;
          obstacles.push({...member,componentId:member.id,a:placement.a,b:placement.b,material});
        }
        cursor = end;
      }
      addSpan(cursor,axes.length);
    }
    const result = {walls,openings,obstacles};
    cache.set(items,result);
    return result;
  }

  function crossesEllipse(u,v,du,dv,hw,hd) {
    const x=u/hw, y=v/hd, dx=du/hw, dy=dv/hd;
    const lengthSquared=dx*dx+dy*dy;
    if (lengthSquared<1e-18) return false;
    const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/lengthSquared));
    return (x+t*dx)**2+(y+t*dy)**2<1-1e-9;
  }

  function crossesSection(a, b, section) {
    const {x,y,cos,sin,hw,hd,round} = section;
    const ax = a.x-x, ay = a.y-y, dx = b.x-a.x, dy = b.y-a.y;
    const u=ax*cos+ay*sin, v=-ax*sin+ay*cos, du=dx*cos+dy*sin, dv=-dx*sin+dy*cos;
    if (round) return crossesEllipse(u,v,du,dv,hw,hd);
    const axes = [[u,du,hw],[v,dv,hd]];
    let enter = 0, exit = 1;
    for (const [origin,delta,half] of axes) {
      if (Math.abs(delta) < 1e-9) {
        if (Math.abs(origin) >= half - 1e-9) return false;
      } else {
        const a = (-half-origin)/delta, b = (half-origin)/delta;
        enter = Math.max(enter,Math.min(a,b));
        exit = Math.min(exit,Math.max(a,b));
        if (exit-enter <= 1e-9) return false;
      }
    }
    return Math.abs(dx)+Math.abs(dy)>1e-9;
  }

  return {version,types,bands,family,attached,hinged,rfComponent,optionsFor,needsReview,normalize,plan,basis,along,station,crossesSection};
}
