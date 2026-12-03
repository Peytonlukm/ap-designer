  let componentPlacement = null, editedComponent = "", formComponent = null;
  let renderedComponents = null, renderedComponentBase = null, renderedComponentReview = null, renderedComponentScale = null;
  let catalogBuilt = false, libraryTab = "catalog";

  const SIMPLIFIED_LIMIT = 1500;
  const INK_PRIMARY = "#1f2933";
  const INK_SECONDARY = "#52606d";
  const INK_FINE = "#7b8794";
  const INK_GLASS = "#3d8bd9";
  const FILL_GLASS = "#eaf4fd";
  const FILL_FACILITY = "#f5f7fa";
  const WARN_AMBER = "#d97706";

  const getComponent = id => project.components.find(item => item.id === id);
  const componentLine = (a, b, attrs) => svg("line",{x1:a.x,y1:a.y,x2:b.x,y2:b.y,...attrs});
  const localPoint = (x, y) => ({x,y});

  function addUprightLabel(group, text, w, d, angle, cx = 0, cy = 0, opts = {}) {
    if (opts.thumbnail) return;
    const minDim = Math.min(w, d);
    if (minDim < 13) return;
    const size = Math.max(4.5, Math.min(8.5, minDim * 0.23));
    const normAngle = -angle;
    const t = svg("text",{
      class:"cad-label",
      "font-size":Number(size.toFixed(2)),
      transform:"translate("+cx+" "+cy+") rotate("+normAngle+")"
    },text);
    group.append(t);
  }

  function wallThicknessOf(item, opts = {}) {
    const baseThick = item.thickness ?? (item.type === "wall.drywall" ? 2.4 : (item.type === "wall.glass" || item.type === "wall.curtain") ? 2.4 : 3.4);
    const overSource = !opts.redraw && !FloorLayout.redraw && !FloorLayout.legacyId;
    return overSource ? Math.min(baseThick, 2.4) : Math.max(1.8, baseThick);
  }

  function wallSpanGeom(wall, span, axes) {
    const len = distance(span.a, span.b);
    const startWall = distance(span.a, wall.a) < 0.02;
    const endWall = distance(span.b, wall.b) < 0.02;
    return {len, startWall, endWall, angle: axes.angle};
  }

  function drawWallOutline(item, plan, opts = {}) {
    const spec = ComponentModel.types[item.type];
    const group = svg("g",{"data-component":item.id,"data-component-type":item.type,class:"plan-component wall-outline"});
    const t = wallThicknessOf(item, opts);
    const pad = 0.55;
    const wallInfo = plan.walls.get(item.id);
    if (!wallInfo) return group;
    for (const span of wallInfo.spans) {
      const {len, startWall, endWall, angle} = wallSpanGeom(item, span, wallInfo.axes);
      const extA = startWall ? t / 2 + pad : 0;
      const extB = endWall ? t / 2 + pad : 0;
      const g = svg("g",{transform:"translate("+span.a.x+" "+span.a.y+") rotate("+angle+")"});
      if (item.type === "wall.unknown") {
        g.append(svg("rect",{
          x:-extA, y:-(t / 2 + pad), width:len + extA + extB, height:t + pad * 2,
          fill:"#ffffff", stroke:WARN_AMBER, "stroke-width":0.8, "stroke-dasharray":"3.5 2"
        }));
      } else {
        g.append(svg("rect",{
          x:-extA, y:-(t / 2 + pad), width:len + extA + extB, height:t + pad * 2,
          fill:spec.stroke, stroke:"none"
        }));
      }
      group.append(g);
    }
    return group;
  }

  function drawWallCore(item, plan, opts = {}) {
    const spec = ComponentModel.types[item.type];
    const group = svg("g",{"data-component":item.id,"data-component-type":item.type,class:"plan-component wall-core"});
    if (!opts.thumbnail) group.append(svg("title",{},item.name+" · "+spec.label+(ComponentModel.needsReview(item)?" · 待确认":"")));
    const t = wallThicknessOf(item, opts);
    const wallInfo = plan.walls.get(item.id);
    if (!wallInfo) return group;
    const coreFill = (!opts.simplified && spec.pattern) ? "url(#"+spec.pattern+")" : (spec.fill || "#ffffff");
    for (const span of wallInfo.spans) {
      const {len, startWall, endWall, angle} = wallSpanGeom(item, span, wallInfo.axes);
      const extA = startWall ? t / 2 : -0.45;
      const extB = endWall ? t / 2 : -0.45;
      const cw = Math.max(0.2, len + extA + extB);
      const g = svg("g",{transform:"translate("+span.a.x+" "+span.a.y+") rotate("+angle+")"});
      if (item.type !== "wall.unknown") {
        g.append(svg("rect",{x:-extA, y:-t / 2, width:cw, height:t, fill:coreFill, stroke:"none"}));
        if (item.type === "wall.glass") {
          g.append(svg("line",{x1:-extA, y1:0, x2:-extA + cw, y2:0, stroke:INK_GLASS, "stroke-width":0.55}));
        } else if (item.type === "wall.curtain") {
          const step = opts.thumbnail ? 9 : 12;
          let d = "M "+(-extA)+" 0 H "+(-extA + cw);
          for (let x = step; x < len - 2; x += step) d += " M "+x+" "+(-t / 2)+" V "+(t / 2);
          g.append(svg("path",{d, fill:"none", stroke:INK_GLASS, "stroke-width":0.55}));
        }
      }
      if (!opts.thumbnail) {
        g.append(svg("line",{x1:0, y1:0, x2:len, y2:0, class:"component-hit", stroke:"transparent", "stroke-width":10}));
      }
      group.append(g);
    }
    return group;
  }

  function drawDoor(group, item, width, wt, opts = {}) {
    const unknownSwing = ComponentModel.hinged(item) && (!item.swing || (item.type === "door.single" && !item.hinge));
    const halfW = wt / 2;
    const jambColor = item.type === "door.unknown" ? WARN_AMBER : INK_PRIMARY;
    if (opts.redraw || FloorLayout.redraw || FloorLayout.legacyId) {
      group.append(svg("rect",{x:0, y:-halfW - 0.3, width, height:wt + 0.6, fill:"#ffffff", stroke:"none"}));
    }
    group.append(svg("path",{
      d:"M 0 "+(-halfW - 0.5)+" V "+(halfW + 0.5)+" M "+width+" "+(-halfW - 0.5)+" V "+(halfW + 0.5),
      fill:"none", stroke:jambColor, "stroke-width":0.75
    }));

    if (item.type === "door.opening") {
      group.append(svg("path",{
        d:"M 0 "+(-halfW)+" H "+width+" M 0 "+halfW+" H "+width,
        fill:"none", stroke:INK_SECONDARY, "stroke-width":0.55, "stroke-dasharray":"2.5 2"
      }));
      return;
    }

    if (item.type === "door.unknown" || unknownSwing) {
      group.append(svg("path",{
        d:"M 0 "+(-halfW)+" H "+width+" M 0 "+halfW+" H "+width,
        fill:"none", stroke:WARN_AMBER, "stroke-width":0.6, "stroke-dasharray":"2.5 2"
      }), svg("circle",{cx:width / 2, cy:0, r:1.15, fill:WARN_AMBER}));
      return;
    }

    if (item.type === "door.sliding") {
      const lt = Math.max(0.85, wt * 0.28);
      const off = Math.max(0.55, wt * 0.16);
      group.append(
        svg("line",{x1:0, y1:0, x2:width, y2:0, stroke:INK_FINE, "stroke-width":0.4}),
        svg("rect",{x:0.4, y:off - lt / 2, width:width * 0.54, height:lt, fill:"#ffffff", stroke:INK_PRIMARY, "stroke-width":0.6}),
        svg("rect",{x:width * 0.46 - 0.4, y:-off - lt / 2, width:width * 0.54, height:lt, fill:"#ffffff", stroke:INK_PRIMARY, "stroke-width":0.6})
      );
      return;
    }

    if (item.type === "door.roller") {
      const box = Math.max(1.4, Math.min(2.6, wt * 0.72));
      group.append(
        svg("line",{x1:box, y1:0, x2:Math.max(box, width - box), y2:0, stroke:INK_PRIMARY, "stroke-width":0.75, "stroke-dasharray":"2.5 1.8"}),
        svg("rect",{x:0, y:-box / 2, width:box, height:box, fill:INK_PRIMARY, stroke:"none"}),
        svg("rect",{x:width - box, y:-box / 2, width:box, height:box, fill:INK_PRIMARY, stroke:"none"})
      );
      return;
    }

    if (item.type === "door.revolving") {
      const r = width / 2;
      const cx = r;
      const arm = r * 0.72;
      const k = r * 0.82;
      const s = r * 0.57;
      group.append(
        svg("circle",{cx, cy:0, r, fill:"#ffffff", "fill-opacity":0.88, stroke:INK_FINE, "stroke-width":0.45}),
        svg("path",{
          d:"M "+(cx - k)+" "+(-s)+" A "+r+" "+r+" 0 0 0 "+(cx - k)+" "+s+
            " M "+(cx + k)+" "+(-s)+" A "+r+" "+r+" 0 0 1 "+(cx + k)+" "+s,
          fill:"none", stroke:INK_PRIMARY, "stroke-width":0.95
        }),
        svg("path",{
          d:"M "+(cx - arm)+" "+(-arm)+" L "+(cx + arm)+" "+arm+" M "+(cx + arm)+" "+(-arm)+" L "+(cx - arm)+" "+arm,
          fill:"none", stroke:INK_PRIMARY, "stroke-width":0.7
        }),
        svg("circle",{cx, cy:0, r:Math.max(0.8, r * 0.12), fill:INK_PRIMARY})
      );
      return;
    }

    // Hinged doors: door.single & door.double
    const side = item.swing === "left" ? -1 : 1;
    const isDouble = item.type === "door.double";
    const leaves = isDouble ? [[0, 1], [width, -1]] : item.hinge === "a" ? [[0, 1]] : [[width, -1]];
    const radius = isDouble ? width / 2 : width;
    const lt = Math.max(0.7, Math.min(1.5, radius * 0.065));
    for (const [hx, dir] of leaves) {
      const tipY = side * radius;
      const lx = dir > 0 ? hx : hx - lt;
      const ly = side < 0 ? tipY : 0;
      const sweep = side * dir > 0 ? 1 : 0;
      const arcStartX = hx + dir * radius;
      const arcEndX = hx + dir * lt;
      group.append(
        svg("path",{
          d:"M "+arcStartX+" 0 A "+radius+" "+radius+" 0 0 "+sweep+" "+arcEndX+" "+tipY,
          fill:"none", stroke:INK_FINE, "stroke-width":0.48
        }),
        svg("rect",{x:lx, y:ly, width:lt, height:radius, fill:"#ffffff", stroke:INK_PRIMARY, "stroke-width":0.62})
      );
    }
  }

  function drawWindow(group, item, width, wt) {
    const isInternal = item.type === "window.internal";
    const h = isInternal ? Math.max(2.2, wt * 0.72) : Math.max(3, wt);
    const hy = h / 2;
    group.append(svg("rect",{
      x:0, y:-hy, width, height:h, fill:"#ffffff", stroke:INK_SECONDARY, "stroke-width":isInternal ? 0.55 : 0.65
    }));
    if (isInternal) {
      group.append(svg("line",{x1:0, y1:0, x2:width, y2:0, stroke:INK_GLASS, "stroke-width":0.72}));
    } else {
      const g = h * 0.19;
      group.append(svg("path",{
        d:"M 0 "+(-g)+" H "+width+" M 0 "+g+" H "+width,
        fill:"none", stroke:INK_GLASS, "stroke-width":0.65
      }));
    }
  }

  function drawColumn(group, item, spec) {
    const {width: w, depth: d} = item;
    if (item.type === "column.round") {
      group.append(svg("ellipse",{cx:0, cy:0, rx:w / 2, ry:d / 2, fill:spec.fill, stroke:spec.stroke, "stroke-width":0.5}));
      return;
    }
    if (item.type === "column.steel") {
      const hw = w / 2, hd = d / 2;
      const tf = Math.max(1.1, Math.min(d * 0.22, w * 0.26));
      const tw = Math.max(1.1, Math.min(w * 0.22, d * 0.26));
      const htw = tw / 2;
      const path = "M "+(-hw)+" "+(-hd)+" H "+hw+" V "+(-hd + tf)+" H "+htw+" V "+(hd - tf)+" H "+hw+" V "+hd+
        " H "+(-hw)+" V "+(hd - tf)+" H "+(-htw)+" V "+(-hd + tf)+" H "+(-hw)+" Z";
      group.append(
        svg("rect",{x:-hw, y:-hd, width:w, height:d, fill:"transparent", stroke:"none"}),
        svg("path",{d:path, fill:spec.fill, stroke:spec.stroke, "stroke-width":0.35})
      );
      return;
    }
    group.append(svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:spec.fill, stroke:spec.stroke, "stroke-width":0.5}));
  }

  function drawFacility(group, item, spec, opts = {}) {
    const {width: w, depth: d} = item;
    const x = -w / 2, y = -d / 2;
    if (!opts.thumbnail && item.sourceDetail && (base === "source" || (!FloorLayout.redraw && !FloorLayout.legacyId))) {
      group.append(svg("rect",{x, y, width:w, height:d, fill:"transparent", stroke:spec.stroke,
        "stroke-opacity":0.55, "stroke-width":0.9, "stroke-dasharray":"4 3"}));
      return;
    }
    const outline = {fill:"none", stroke:spec.stroke, "stroke-width":0.8};
    if (!opts.thumbnail && item.detailLines?.length) {
      group.append(svg("rect",{x, y, width:w, height:d, fill:"transparent"}),
        ...item.detailLines.map(points => svg("polyline",{...outline,
          points:points.map(([u, v]) => [x + u * w, y + v * d].join(",")).join(" ")})));
      return;
    }

    if (item.type === "facility.void") {
      group.append(
        svg("rect",{x, y, width:w, height:d, fill:"transparent", stroke:INK_FINE, "stroke-width":0.75, "stroke-dasharray":"3.5 2.5"}),
        svg("path",{d:"M "+x+" "+y+" L "+(-x)+" "+(-y)+" M "+(-x)+" "+y+" L "+x+" "+(-y),
          fill:"none", stroke:"#9aa5b1", "stroke-width":0.55, "stroke-dasharray":"3 2.5"})
      );
      addUprightLabel(group, "中庭", w, d, item.angle, 0, 0, opts);
      return;
    }

    group.append(svg("rect",{x, y, width:w, height:d, ...outline, fill:FILL_FACILITY}));

    if (item.type === "facility.stair") {
      const steps = (!opts.thumbnail && project?.scaleCalibrated && project?.rfSettings?.metresPerPixel)
        ? Math.max(4, Math.min(24, Math.round((d * project.rfSettings.metresPerPixel) / 0.28)))
        : (opts.thumbnail ? 7 : 10);
      let treadD = "";
      for (let i = 1; i < steps; i++) {
        const at = y + (i * d) / steps;
        treadD += "M "+x+" "+at+" H "+(-x)+" ";
      }
      const ah = Math.min(w * 0.22, d * 0.14, 4.5);
      const ay1 = -y * 0.68, ay2 = y * 0.68;
      const by = 0, bk = Math.min(w * 0.14, 3);
      group.append(
        svg("path",{d:treadD, fill:"none", stroke:INK_FINE, "stroke-width":0.46}),
        svg("path",{d:"M "+x+" "+(by + bk)+" L "+(-bk)+" "+(by + bk * 0.2)+" L "+bk+" "+(by - bk * 0.2)+" L "+(-x)+" "+(by - bk),
          fill:"none", stroke:INK_SECONDARY, "stroke-width":0.6}),
        svg("path",{d:"M 0 "+ay1+" V "+ay2+" M "+(-ah)+" "+(ay2 + ah)+" L 0 "+ay2+" "+ah+" "+(ay2 + ah),
          fill:"none", stroke:INK_SECONDARY, "stroke-width":0.7})
      );
      addUprightLabel(group, "上", w, d, item.angle, 0, d * 0.26, opts);
    } else if (item.type === "facility.lift") {
      const ix = x * 0.78, iy = y * 0.74, iw = w * 0.78, ih = d * 0.74;
      group.append(
        svg("rect",{x:ix, y:iy, width:iw, height:ih, fill:"#ffffff", stroke:INK_SECONDARY, "stroke-width":0.65}),
        svg("path",{d:"M "+ix+" "+iy+" L "+(ix + iw)+" "+(iy + ih)+" M "+(ix + iw)+" "+iy+" L "+ix+" "+(iy + ih),
          fill:"none", stroke:INK_FINE, "stroke-width":0.48}),
        svg("line",{x1:x * 0.52, y1:-y, x2:-x * 0.52, y2:-y, stroke:INK_PRIMARY, "stroke-width":1.7})
      );
    } else if (item.type === "facility.shaft") {
      group.append(svg("path",{
        d:"M "+x+" "+y+" L "+(-x)+" "+(-y)+" M "+(-x)+" "+y+" L "+x+" "+(-y),
        fill:"none", stroke:INK_FINE, "stroke-width":0.55
      }));
      addUprightLabel(group, "管井", w, d, item.angle, 0, 0, opts);
    } else if (item.type === "facility.ramp") {
      const ah = Math.min(w * 0.24, d * 0.18, 5);
      const ay1 = -y * 0.7, ay2 = y * 0.7;
      group.append(svg("path",{
        d:"M 0 "+ay1+" V "+ay2+" M "+(-ah)+" "+(ay2 + ah)+" L 0 "+ay2+" "+ah+" "+(ay2 + ah),
        fill:"none", stroke:INK_SECONDARY, "stroke-width":0.75
      }));
      addUprightLabel(group, "坡道", w, d, item.angle, 0, d * 0.22, opts);
    } else if (item.type === "facility.escalator") {
      const bw = Math.max(1.2, Math.min(w * 0.16, 3.2));
      const innerL = x + bw, innerR = -x - bw;
      const steps = opts.thumbnail ? 8 : Math.max(6, Math.min(20, Math.round(d / 3.2)));
      let treadD = "";
      for (let i = 1; i < steps; i++) {
        const at = y + (i * d) / steps;
        treadD += "M "+innerL+" "+at+" H "+innerR+" ";
      }
      const ah = Math.min((innerR - innerL) * 0.28, d * 0.14, 4);
      const ay1 = -y * 0.66, ay2 = y * 0.66;
      group.append(
        svg("rect",{x, y, width:bw, height:d, fill:"#e5e7eb", stroke:INK_SECONDARY, "stroke-width":0.55}),
        svg("rect",{x:innerR, y, width:bw, height:d, fill:"#e5e7eb", stroke:INK_SECONDARY, "stroke-width":0.55}),
        svg("path",{d:treadD, fill:"none", stroke:INK_FINE, "stroke-width":0.42}),
        svg("path",{d:"M 0 "+ay1+" V "+ay2+" M "+(-ah)+" "+(ay2 + ah)+" L 0 "+ay2+" "+ah+" "+(ay2 + ah),
          fill:"none", stroke:INK_SECONDARY, "stroke-width":0.7})
      );
      addUprightLabel(group, "上", w, d, item.angle, 0, d * 0.24, opts);
    }
  }

  function drawChair(group, cx, cy, size, facingDeg, stroke) {
    const s = Math.max(2.2, size);
    const g = svg("g",{transform:"translate("+cx+" "+cy+") rotate("+facingDeg+")"});
    const seatH = s * 0.82;
    const backH = Math.max(0.8, s * 0.22);
    g.append(
      svg("rect",{x:-s / 2, y:-s / 2, width:s, height:seatH, rx:s * 0.2, fill:"#ffffff", stroke, "stroke-width":0.52}),
      svg("rect",{x:-s * 0.46, y:s / 2 - backH, width:s * 0.92, height:backH, rx:backH * 0.45, fill:FILL_FACILITY, stroke, "stroke-width":0.52})
    );
    group.append(g);
  }

  function drawFurniture(group, item, spec, opts = {}) {
    const {width: w, depth: d} = item;
    const stroke = spec.stroke;
    const style = {fill:spec.fill || "#ffffff", stroke, "stroke-width":0.62};
    const box = (x, y, width, height, attrs = {}) => svg("rect",{...style, x, y, width, height, ...attrs});

    if (item.type === "furniture.chair") {
      const s = Math.min(w, d);
      group.append(svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:"transparent", stroke:"none"}));
      drawChair(group, 0, 0, s, 0, stroke);
      return;
    }

    if (item.type === "desk.single") {
      const seat = Math.min(w * 0.36, d * 0.56);
      const monW = w * 0.42;
      const monY = -d / 2 + d * 0.2;
      group.append(
        box(-w / 2, -d / 2, w, d),
        svg("path",{d:"M "+(-monW / 2)+" "+monY+" H "+(monW / 2)+" M 0 "+monY+" V "+(monY - d * 0.08),
          fill:"none", stroke:INK_FINE, "stroke-width":0.65})
      );
      drawChair(group, 0, d / 2 + seat * 0.42, seat, 0, stroke);
      return;
    }

    if (item.type === "desk.cluster") {
      const seats = item.seats ?? 4;
      const topN = Math.ceil(seats / 2);
      const botN = seats - topN;
      const cols = Math.max(topN, botN, 1);
      const deskH = d * 0.54;
      const chairSize = Math.min((w / cols) * 0.56, d * 0.2);
      group.append(svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:"transparent", stroke:"none"}));
      group.append(box(-w / 2, -deskH / 2, w, deskH));
      let divD = "";
      for (let i = 1; i < cols; i++) {
        const dx = -w / 2 + (i * w) / cols;
        divD += "M "+dx+" "+(-deskH / 2)+" V "+(deskH / 2)+" ";
      }
      if (divD) group.append(svg("path",{d:divD, fill:"none", stroke, "stroke-width":0.45}));
      group.append(svg("line",{x1:-w / 2, y1:0, x2:w / 2, y2:0, stroke:INK_SECONDARY, "stroke-width":0.95}));
      for (let i = 0; i < topN; i++) {
        const cx = -w / 2 + ((i + 0.5) * w) / topN;
        drawChair(group, cx, -d * 0.38, chairSize, 180, stroke);
      }
      for (let i = 0; i < botN; i++) {
        const cx = -w / 2 + ((i + 0.5) * w) / botN;
        drawChair(group, cx, d * 0.38, chairSize, 0, stroke);
      }
      return;
    }

    if (item.type === "furniture.meeting") {
      const seats = item.seats ?? 8;
      const perSide = Math.ceil(seats / 2);
      const botCount = seats - perSide;
      const chair = Math.min((w / perSide) * 0.62, d * 0.2);
      group.append(svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:"transparent", stroke:"none"}));
      group.append(box(-w / 2, -d * 0.26, w, d * 0.52, {rx:Math.min(w, d) * 0.1}));
      for (let i = 0; i < perSide; i++) {
        const cx = -w / 2 + ((i + 0.5) * w) / perSide;
        drawChair(group, cx, -d * 0.38, chair, 180, stroke);
      }
      for (let i = 0; i < botCount; i++) {
        const cx = -w / 2 + ((i + 0.5) * w) / botCount;
        drawChair(group, cx, d * 0.38, chair, 0, stroke);
      }
      return;
    }

    if (item.type === "furniture.table") {
      const seats = item.seats ?? 4;
      const rx = w * 0.31, ry = d * 0.31;
      const ringX = w * 0.41, ringY = d * 0.41;
      const chair = Math.min(w, d) * Math.min(0.18, 1.35 / Math.max(seats, 4));
      group.append(
        svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:"transparent", stroke:"none"}),
        svg("ellipse",{...style, cx:0, cy:0, rx, ry})
      );
      for (let i = 0; i < seats; i++) {
        const theta = (Math.PI * 2 * i) / seats;
        const cx = Math.cos(theta) * ringX;
        const cy = Math.sin(theta) * ringY;
        const facingDeg = (theta * 180) / Math.PI - 90;
        drawChair(group, cx, cy, chair, facingDeg, stroke);
      }
      return;
    }

    if (item.type === "furniture.booth") {
      const bw = w * 0.24, tw = w * 0.42, back = Math.max(1.2, bw * 0.28);
      group.append(
        svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:"transparent", stroke:"none"}),
        box(-w / 2, -d / 2, bw, d, {rx:1}),
        svg("rect",{x:-w / 2, y:-d / 2, width:back, height:d, fill:FILL_FACILITY, stroke, "stroke-width":0.52}),
        box(w / 2 - bw, -d / 2, bw, d, {rx:1}),
        svg("rect",{x:w / 2 - back, y:-d / 2, width:back, height:d, fill:FILL_FACILITY, stroke, "stroke-width":0.52}),
        box(-tw / 2, -d * 0.44, tw, d * 0.88, {rx:1.2})
      );
      return;
    }

    if (item.type === "furniture.sofa") {
      const r = Math.min(w, d) * 0.12;
      const backH = d * 0.26;
      const armW = Math.min(w * 0.14, d * 0.28);
      const cushions = w / Math.max(d, 1) >= 2.2 ? 3 : 2;
      let seamD = "";
      const innerW = w - armW * 2;
      for (let i = 1; i < cushions; i++) {
        const sx = -w / 2 + armW + (innerW * i) / cushions;
        seamD += "M "+sx+" "+(-d / 2 + backH)+" V "+(d / 2)+" ";
      }
      group.append(
        box(-w / 2, -d / 2, w, d, {rx:r}),
        svg("rect",{x:-w / 2, y:-d / 2, width:w, height:backH, rx:r * 0.6, fill:FILL_FACILITY, stroke, "stroke-width":0.55}),
        svg("rect",{x:-w / 2, y:-d / 2 + backH * 0.5, width:armW, height:d - backH * 0.5, rx:r * 0.5, fill:FILL_FACILITY, stroke, "stroke-width":0.55}),
        svg("rect",{x:w / 2 - armW, y:-d / 2 + backH * 0.5, width:armW, height:d - backH * 0.5, rx:r * 0.5, fill:FILL_FACILITY, stroke, "stroke-width":0.55}),
        ...(seamD ? [svg("path",{d:seamD, fill:"none", stroke, "stroke-width":0.45})] : [])
      );
      return;
    }

    if (item.type === "furniture.counter") {
      const inset = Math.min(d * 0.2, 2.6);
      group.append(
        box(-w / 2, -d / 2, w, d),
        svg("line",{x1:-w / 2, y1:d / 2 - inset, x2:w / 2, y2:d / 2 - inset, stroke, "stroke-width":0.45})
      );
      return;
    }

    if (item.type === "furniture.storage") {
      group.append(
        box(-w / 2, -d / 2, w, d),
        svg("path",{d:"M "+(-w / 2)+" "+(-d / 2)+" L "+(w / 2)+" "+(d / 2)+" M "+(w / 2)+" "+(-d / 2)+" L "+(-w / 2)+" "+(d / 2),
          fill:"none", stroke:"#9aa5b1", "stroke-width":0.48})
      );
      return;
    }

    if (item.type === "furniture.rack") {
      const vx = w * 0.28;
      const vy = -d * 0.24, vg = Math.max(1.2, d * 0.11);
      group.append(
        svg("rect",{x:-w / 2, y:-d / 2, width:w, height:d, fill:FILL_FACILITY, stroke:spec.stroke, "stroke-width":0.72}),
        svg("line",{x1:-w / 2, y1:d / 2, x2:w / 2, y2:d / 2, stroke:INK_PRIMARY, "stroke-width":1.4}),
        svg("path",{d:"M "+(-vx)+" "+(vy - vg)+" H "+vx+" M "+(-vx)+" "+vy+" H "+vx+" M "+(-vx)+" "+(vy + vg)+" H "+vx,
          fill:"none", stroke:INK_FINE, "stroke-width":0.5})
      );
      addUprightLabel(group, "机柜", w, d, item.angle, 0, d * 0.12, opts);
      return;
    }

    if (item.type === "furniture.bed") {
      const headH = Math.max(1.2, d * 0.08);
      const pilH = d * 0.17;
      const pilY = -d / 2 + headH + d * 0.05;
      const isDouble = w >= d * 0.65;
      const duvetY = -d / 2 + headH + pilH + d * 0.12;
      group.append(
        box(-w / 2, -d / 2, w, d, {rx:Math.min(w, d) * 0.05}),
        svg("rect",{x:-w / 2, y:-d / 2, width:w, height:headH, fill:FILL_FACILITY, stroke:INK_SECONDARY, "stroke-width":0.55})
      );
      if (isDouble) {
        const pw = w * 0.38;
        group.append(
          box(-w * 0.44, pilY, pw, pilH, {rx:pilH * 0.25}),
          box(w * 0.06, pilY, pw, pilH, {rx:pilH * 0.25})
        );
      } else {
        const pw = w * 0.68;
        group.append(box(-pw / 2, pilY, pw, pilH, {rx:pilH * 0.25}));
      }
      group.append(svg("path",{
        d:"M "+(-w / 2)+" "+duvetY+" H "+(w / 2)+" M "+(w * 0.12)+" "+duvetY+" L "+(w / 2)+" "+(duvetY + d * 0.18),
        fill:"none", stroke, "stroke-width":0.52
      }));
      return;
    }

    group.append(box(-w / 2, -d / 2, w, d));
  }

  function drawComponent(item, plan, opts = {}) {
    const spec = ComponentModel.types[item.type];
    const group = svg("g",{"data-component":item.id,"data-component-type":item.type,class:"plan-component"});
    if (!opts.thumbnail) group.append(svg("title",{},item.name+" · "+spec.label+(ComponentModel.needsReview(item)?" · 待确认":"")));
    if (ComponentModel.attached(item)) {
      const placement = plan.openings.get(item.id);
      const {a, b, angle, thickness} = placement;
      const width = distance(a, b);
      const wt = Math.max(2.4, thickness ?? 3.4);
      const marker = svg("g",{transform:"translate("+a.x+" "+a.y+") rotate("+angle+")"});
      if (spec.family === "window") drawWindow(marker, item, width, wt);
      else drawDoor(marker, item, width, wt, opts);
      if (!opts.thumbnail) {
        marker.append(componentLine(localPoint(0, 0), localPoint(width, 0), {class:"component-hit", stroke:"transparent", "stroke-width":11}));
      }
      group.append(marker);
    } else {
      const shape = svg("g",{transform:"translate("+item.x+" "+item.y+") rotate("+(item.angle ?? 0)+")"});
      if (spec.family === "column") drawColumn(shape, item, spec);
      else if (spec.family === "facility") drawFacility(shape, item, spec, opts);
      else drawFurniture(shape, item, spec, opts);
      group.append(shape);
    }
    return group;
  }

  function drawReviewOverlay(item, plan) {
    const kind = ComponentModel.family(item);
    if (kind === "wall") {
      const frag = document.createDocumentFragment();
      const wallInfo = plan.walls.get(item.id);
      if (!wallInfo) return frag;
      for (const span of wallInfo.spans) {
        frag.append(svg("line",{x1:span.a.x, y1:span.a.y, x2:span.b.x, y2:span.b.y, class:"cad-review-wall"}));
      }
      return frag;
    }
    if (ComponentModel.attached(item)) {
      const {a, b, angle, thickness} = plan.openings.get(item.id);
      const width = distance(a, b);
      const h = Math.max(4, (thickness ?? 3.4) + 3.5);
      return svg("rect",{
        x:-1.5, y:-h / 2, width:width + 3, height:h, rx:1.5, class:"cad-review-outline",
        transform:"translate("+a.x+" "+a.y+") rotate("+angle+")"
      });
    }
    if (item.type === "column.round") {
      return svg("ellipse",{
        cx:0, cy:0, rx:item.width / 2 + 2, ry:item.depth / 2 + 2, class:"cad-review-outline",
        transform:"translate("+item.x+" "+item.y+") rotate("+item.angle+")"
      });
    }
    return svg("rect",{
      x:-item.width / 2 - 2, y:-item.depth / 2 - 2, width:item.width + 4, height:item.depth + 4, rx:1.5,
      class:"cad-review-outline", transform:"translate("+item.x+" "+item.y+") rotate("+item.angle+")"
    });
  }

  function renderComponents(force = false) {
    const reviewOn = Boolean($("show-review")?.checked);
    const scaleKey = project.scaleCalibrated ? String(project.rfSettings?.metresPerPixel) : "";
    if (renderedComponents !== project.components || renderedComponentBase !== base ||
        renderedComponentReview !== reviewOn || renderedComponentScale !== scaleKey || force) {
      const wallOutlines = document.createDocumentFragment();
      const wallCores = document.createDocumentFragment();
      const openingsAndCols = document.createDocumentFragment();
      const furniture = document.createDocumentFragment();
      const facilities = document.createDocumentFragment();
      const reviews = document.createDocumentFragment();
      const plan = ComponentModel.plan(project.components);
      const opts = {simplified: project.components.length > SIMPLIFIED_LIMIT};

      for (const item of project.components) {
        const kind = ComponentModel.family(item);
        if (kind === "wall") {
          wallOutlines.append(drawWallOutline(item, plan, opts));
          wallCores.append(drawWallCore(item, plan, opts));
        } else if (kind === "facility") {
          facilities.append(drawComponent(item, plan, opts));
        } else if (kind === "furniture") {
          furniture.append(drawComponent(item, plan, opts));
        } else {
          openingsAndCols.append(drawComponent(item, plan, opts));
        }
        if (reviewOn && ComponentModel.needsReview(item)) {
          reviews.append(drawReviewOverlay(item, plan));
        }
      }
      const structure = document.createDocumentFragment();
      structure.append(wallOutlines, wallCores, openingsAndCols);
      $("component-facility-layer").replaceChildren(facilities);
      $("component-structure-layer").replaceChildren(structure);
      $("component-furniture-layer").replaceChildren(furniture);
      if ($("component-review-layer")) $("component-review-layer").replaceChildren(reviews);
      renderedComponents = project.components;
      renderedComponentBase = base;
      renderedComponentReview = reviewOn;
      renderedComponentScale = scaleKey;
      if ($("component-placed-count")) $("component-placed-count").textContent = String(project.components.length);
      if ($("component-library-dialog")?.open) searchComponents();
    }
    const show = $("show-components").checked;
    $("component-facility-layer").style.display = show ? "" : "none";
    $("component-structure-layer").style.display = show ? "" : "none";
    $("component-furniture-layer").style.display = show && $("show-furniture").checked ? "" : "none";
    if ($("component-review-layer")) $("component-review-layer").style.display = show && reviewOn ? "" : "none";
    const draft = $("component-draft");
    const anchor = componentPlacement?.anchor;
    draft.replaceChildren(...(anchor ? [svg("circle",{cx:anchor.x, cy:anchor.y, r:3.5, fill:"#ffffff", stroke:"#2463eb", "stroke-width":1.6})] : []));
  }

  function componentChanges(items) {
    const next = ComponentModel.normalize(items, bounds);
    const before = structuredClone(project);
    project.components = next;
    try { commit(before); }
    catch (error) { project = before; throw error; }
    render();
  }

  function replaceComponent(item) {
    componentChanges(project.components.map(row => row.id === item.id ? item : row));
  }

  function makeThumbnailSvg(type) {
    const spec = ComponentModel.types[type];
    const kind = spec.family;
    const icon = svg("svg",{viewBox:"0 0 64 42","aria-hidden":"true"});
    const opts = {thumbnail:true, redraw:true, simplified:false};
    if (kind === "wall") {
      const w = {id:"t-w", type, name:"", status:"confirmed", evidence:"", a:{x:10, y:21}, b:{x:54, y:21}, thickness:6};
      const plan = ComponentModel.plan([w]);
      icon.append(drawWallOutline(w, plan, opts), drawWallCore(w, plan, opts));
    } else if (ComponentModel.attached({type})) {
      const host = {id:"t-h", type:"wall.concrete", name:"", status:"confirmed", evidence:"", a:{x:6, y:26}, b:{x:58, y:26}, thickness:4.2};
      const opening = {
        id:"t-o", type, name:"", status:"confirmed", evidence:"", wallId:"t-h", offset:26, width:24,
        ...(kind === "door" ? {state:type === "door.opening" ? "open" : "closed", hinge:"a", swing:"left"} : {})
      };
      const plan = ComponentModel.plan([host, opening]);
      if (type === "door.revolving") {
        icon.setAttribute("viewBox", "0 0 64 42");
        host.a.y = host.b.y = 21;
        opening.width = 22;
        const p2 = ComponentModel.plan([host, opening]);
        icon.append(drawWallOutline(host, p2, opts), drawWallCore(host, p2, opts), drawComponent(opening, p2, opts));
      } else {
        if (type === "door.single") { host.a.y = host.b.y = 31; opening.width = 22; }
        else if (type === "door.double") { host.a.y = host.b.y = 30; opening.width = 28; }
        else { host.a.y = host.b.y = 21; opening.width = 28; }
        const p2 = ComponentModel.plan([host, opening]);
        icon.append(drawWallOutline(host, p2, opts), drawWallCore(host, p2, opts), drawComponent(opening, p2, opts));
      }
    } else {
      let w = 34, d = 24, cy = 21;
      if (kind === "column") { w = 18; d = 18; }
      else if (type === "facility.stair" || type === "facility.escalator") { w = 24; d = 30; }
      else if (type === "facility.lift" || type === "facility.shaft" || type === "facility.void") { w = 26; d = 26; }
      else if (type === "facility.ramp") { w = 26; d = 28; }
      else if (type === "desk.single") { w = 28; d = 14; cy = 17; }
      else if (type === "desk.cluster") { w = 44; d = 30; }
      else if (type === "furniture.meeting") { w = 46; d = 28; }
      else if (type === "furniture.table") { w = 32; d = 32; }
      else if (type === "furniture.booth") { w = 38; d = 24; }
      else if (type === "furniture.sofa") { w = 40; d = 20; }
      else if (type === "furniture.counter") { w = 40; d = 14; }
      else if (type === "furniture.storage") { w = 34; d = 18; }
      else if (type === "furniture.rack") { w = 24; d = 26; }
      else if (type === "furniture.chair") { w = 18; d = 18; }
      else if (type === "furniture.bed") { w = 26; d = 30; }
      const item = {
        id:"t-b", type, name:"", status:"confirmed", evidence:"", x:32, y:cy, width:w, depth:d, angle:0,
        ...(spec.seats ? {seats:Math.min(spec.seats.default, 6)} : {})
      };
      const plan = ComponentModel.plan([item]);
      icon.append(drawComponent(item, plan, opts));
    }
    return icon;
  }

  const catalogFamilies = [
    ["wall", "墙体"],
    ["door", "门与开口"],
    ["window", "窗"],
    ["column", "结构柱"],
    ["facility", "固定设施"],
    ["furniture", "工位与家具"]
  ];

  function buildCatalogGrid() {
    if (catalogBuilt) return;
    catalogBuilt = true;
    const container = $("component-catalog-grid");
    if (!container) return;
    const frag = document.createDocumentFragment();
    for (const [kind, heading] of catalogFamilies) {
      const entries = Object.entries(ComponentModel.types).filter(([, spec]) => spec.family === kind);
      if (!entries.length) continue;
      const section = element("section", "", "catalog-family");
      section.dataset.family = kind;
      section.append(element("div", heading, "catalog-family-title"));
      const grid = element("div", "", "catalog-cards");
      for (const [type, spec] of entries) {
        const card = element("button", "", "catalog-card");
        card.type = "button";
        card.dataset.catalogType = type;
        card.dataset.searchText = (spec.label + " " + heading + " " + type).toLowerCase();
        card.title = spec.label;
        card.append(makeThumbnailSvg(type), element("span", spec.label));
        card.addEventListener("click", () => beginComponentPlacement(type));
        grid.append(card);
      }
      section.append(grid);
      frag.append(section);
    }
    container.replaceChildren(frag);
  }

  function setLibraryTab(next) {
    libraryTab = next;
    $("component-tab-catalog")?.setAttribute("aria-pressed", String(next === "catalog"));
    $("component-tab-placed")?.setAttribute("aria-pressed", String(next === "placed"));
    if ($("component-catalog-panel")) $("component-catalog-panel").hidden = next !== "catalog";
    if ($("component-placed-panel")) $("component-placed-panel").hidden = next !== "placed";
  }

  function searchComponents() {
    const key = ($("component-search")?.value ?? "").trim().toLowerCase();
    // Filter catalog cards
    const grid = $("component-catalog-grid");
    if (grid) {
      let visibleCards = 0;
      for (const section of grid.querySelectorAll(".catalog-family")) {
        let count = 0;
        for (const card of section.querySelectorAll(".catalog-card")) {
          const match = !key || card.dataset.searchText.includes(key);
          card.hidden = !match;
          if (match) count += 1;
        }
        section.hidden = count === 0;
        visibleCards += count;
      }
      let emptyMsg = grid.querySelector(".catalog-empty");
      if (!visibleCards) {
        if (!emptyMsg) {
          emptyMsg = element("p", "没有匹配的标准组件类型。", "empty catalog-empty");
          grid.append(emptyMsg);
        }
      } else if (emptyMsg) {
        emptyMsg.remove();
      }
    }
    // Filter placed components
    const entries = project.components.filter(item =>
      (item.name + " " + ComponentModel.types[item.type].label).toLowerCase().includes(key));
    $("component-list").replaceChildren(...entries.map(item => {
      const button = element("button", "", "radio-row");
      button.type = "button";
      button.dataset.componentRow = item.id;
      button.append(element("span", item.name, "object-name"),
        element("small", ComponentModel.needsReview(item) ? "待确认" : ComponentModel.types[item.type].label));
      button.addEventListener("click", () => { $("component-library-dialog").close(); openComponent(item.id); });
      return button;
    }));
    if (!entries.length) $("component-list").append(element("p", key ? "没有匹配的组件。" : "本图还没有标准组件。", "empty"));
  }

  function clearComponentPlacement() {
    componentPlacement = null;
  }

  function beginComponentPlacement(type, id = "", copy = false) {
    if (ComponentModel.attached({type}) && !project.components.some(x => ComponentModel.family(x) === "wall")) {
      notice("放置门窗前，请先在图上放置一段标准墙。");
      return;
    }
    for (const key of ["component-library-dialog", "component-dialog"]) if ($(key)?.open) $(key).close();
    setMode("component-place");
    componentPlacement = {type, id, copy, anchor:null, wallId:"", start:0};
    $("show-components").checked = true;
    if (ComponentModel.family({type}) === "furniture") $("show-furniture").checked = true;
    $("mode-tip").textContent = copy ? "点击新位置摆放副本。按 Esc 取消。" :
      ComponentModel.attached({type}) ? "在宿主墙上依次选开口两端。按 Esc 取消。" :
        typesPlacementHint(type);
    renderComponents();
    map.focus({preventScroll:true});
  }

  function typesPlacementHint(type) {
    return ComponentModel.family({type}) === "wall" ? "依次点击墙体两端。按 Esc 取消。" :
      "依次点击外形的两个对角。按 Esc 取消。";
  }

  function nearestComponentWall(p) {
    let found = null, tolerance = 15 / map.getScreenCTM().a;
    for (const {item, axes} of ComponentModel.plan(project.components).walls.values()) {
      const offset = Math.max(0, Math.min(axes.length, ComponentModel.station(item, p)));
      const onWall = ComponentModel.along(item, offset, axes), deviation = distance(p, onWall);
      if (deviation <= tolerance) { found = {wallId:item.id, offset, onWall}; tolerance = deviation; }
    }
    return found;
  }

  function placeComponent(p) {
    if (!componentPlacement) return;
    const step = componentPlacement;
    const previous = step.id ? getComponent(step.id) : null;
    const spec = ComponentModel.types[step.type];
    if (!inside(p)) { notice("请在图纸范围内选点。"); return; }
    const item = previous ? {...previous} : {id:newId("component"), type:step.type, name:nextName(spec.label, project.components)};
    if (step.copy) {
      Object.assign(item, {id:newId("component"), name:nextName(spec.label, project.components), x:p.x, y:p.y});
    } else if (ComponentModel.attached(item)) {
      if (!step.anchor) {
        const nearest = nearestComponentWall(p);
        if (!nearest) { notice("请在标准墙上选择开口端点。"); return; }
        Object.assign(step, {wallId:nearest.wallId, start:nearest.offset, anchor:nearest.onWall});
        $("mode-tip").textContent = "点击同一面墙上的另一端。按 Esc 取消。";
        renderComponents();
        return;
      }
      const wall = getComponent(step.wallId);
      const end = Math.max(0, Math.min(ComponentModel.basis(wall).length, ComponentModel.station(wall, p)));
      Object.assign(item, {wallId:wall.id, offset:(step.start + end) / 2, width:Math.abs(step.start - end)});
    } else if (!step.anchor) {
      step.anchor = {x:p.x, y:p.y};
      renderComponents();
      return;
    } else if (spec.family === "wall") {
      Object.assign(item, {a:step.anchor, b:{x:p.x, y:p.y}});
    } else {
      Object.assign(item, {x:(p.x + step.anchor.x) / 2, y:(p.y + step.anchor.y) / 2,
        width:Math.abs(p.x - step.anchor.x), depth:Math.abs(p.y - step.anchor.y), angle:0});
    }
    try {
      if (previous && !step.copy) replaceComponent(item);
      else componentChanges([...project.components, item]);
      setMode("select");
      openComponent(item.id);
    } catch (error) { notice(error.message); }
  }

  function movement(item, start, p) {
    const dx = p.x - start.x, dy = p.y - start.y;
    if (!ComponentModel.attached(item)) return {dx, dy};
    const wall = getComponent(item.wallId), axes = ComponentModel.basis(wall);
    const along = dx * axes.cos + dy * axes.sin;
    return {dx:along * axes.cos, dy:along * axes.sin, along};
  }

  function previewComponentMove(drag, p) {
    const item = getComponent(drag.componentId);
    const {dx, dy} = movement(item, drag.componentStart, p);
    const ids = ComponentModel.family(item) === "wall" ?
      [item.id, ...ComponentModel.plan(project.components).walls.get(item.id).members.map(x => x.id)] : [item.id];
    for (const id of ids) {
      for (const node of map.querySelectorAll('[data-component="' + id + '"]')) {
        node.setAttribute("transform", "translate(" + dx + " " + dy + ")");
      }
    }
  }

  function finishComponentMove(drag, p) {
    const original = getComponent(drag.componentId);
    if (!drag.moved) { openComponent(original.id); return; }
    const {dx, dy, along} = movement(original, drag.componentStart, p);
    const item = {...original};
    if (ComponentModel.attached(item)) item.offset += along;
    else if (ComponentModel.family(item) === "wall") {
      item.a = {x:item.a.x + dx, y:item.a.y + dy};
      item.b = {x:item.b.x + dx, y:item.b.y + dy};
    } else { item.x += dx; item.y += dy; }
    try { replaceComponent(item); }
    catch (error) { renderComponents(true); notice(error.message); }
  }

  const measuredKeys = new Set(["width", "depth", "offset", "thickness"]);

  function field(container, key, label, value, options = null) {
    const wrapper = element("div", "", "field");
    const name = element("label", label), control = document.createElement(options ? "select" : "input");
    name.htmlFor = control.id = "component-" + key;
    control.dataset.componentField = key;
    if (options) {
      for (const [item, text] of options) control.add(new Option(text, item));
      control.value = value ?? "";
    } else {
      control.type = "number";
      control.step = "any";
      const factor = project.scaleCalibrated && measuredKeys.has(key) ? project.rfSettings.metresPerPixel : 1;
      control.value = value == null ? "" : String(Number((value * factor).toFixed(8)));
      control.dataset.factor = String(factor);
      if (value != null) control.dataset.raw = String(value);
      control.dataset.initial = control.value;
      control.required = !["thickness", "2.4", "5", "6"].includes(key);
    }
    wrapper.append(name, control);
    container.append(wrapper);
  }

  function componentFormFields(item) {
    const fields = $("component-fields");
    fields.replaceChildren();
    const spec = ComponentModel.types[item.type];
    const kind = spec.family;
    const unit = project.scaleCalibrated ? " (m)" : " (图纸 px)";
    if (kind === "wall") {
      for (const [key, label] of [["a", "起点"], ["b", "终点"]]) {
        field(fields, key + "X", label + " X (图纸 px)", item[key].x);
        field(fields, key + "Y", label + " Y (图纸 px)", item[key].y);
      }
      field(fields, "thickness", "墙厚" + unit, item.thickness);
    } else if (ComponentModel.attached(item)) {
      const hosts = project.components.filter(x => ComponentModel.family(x) === "wall").map(x => [x.id, x.name]);
      field(fields, "wallId", "宿主墙", item.wallId, hosts);
      field(fields, "offset", "沿墙中心距" + unit, item.offset);
      field(fields, "width", "开口宽度" + unit, item.width);
      if (kind === "door" && item.type !== "door.opening")
        field(fields, "state", "门状态", item.state, [["unknown", "待确认"], ["open", "开门"], ["closed", "关门"]]);
      if (item.type === "door.single")
        field(fields, "hinge", "合页端", item.hinge, [["", "待确认"], ["a", "墙起点端"], ["b", "墙终点端"]]);
      if (ComponentModel.hinged(item))
        field(fields, "swing", "开启侧", item.swing, [["", "待确认"], ["left", "沿墙向左"], ["right", "沿墙向右"]]);
    } else {
      field(fields, "x", "中心 X (图纸 px)", item.x);
      field(fields, "y", "中心 Y (图纸 px)", item.y);
      field(fields, "width", "宽度" + unit, item.width);
      field(fields, "depth", "进深" + unit, item.depth);
      field(fields, "angle", "朝向 (°)", item.angle);
      if (spec.seats) field(fields, "seats", "座位数 (" + spec.seats.min + "–" + spec.seats.max + ")", item.seats ?? spec.seats.default);
      if (kind === "facility") field(fields, "sourceDetail", "底图细节", String(item.sourceDetail ?? false),
        [["false", "绘制标准符号"], ["true", "保留原图线稿"]]);
    }
    const affectsRf = ComponentModel.rfComponent(item) && item.type !== "door.opening";
    if (affectsRf) {
      const allowed = ComponentModel.optionsFor(item).map(key => [key, RfCore.materials[key].label]);
      const defaultMat = spec.defaultMaterial && allowed.some(([k]) => k === spec.defaultMaterial) ? spec.defaultMaterial : allowed[0][0];
      field(fields, "material", "射频材质", item.material ?? defaultMat, allowed);
      for (const band of ComponentModel.bands) field(fields, band, band + " GHz 衰减 (dB)", item.lossDb?.[band]);
    }
    $("component-model-note").textContent = affectsRf ?
      "衰减留空时采用所选材质的参考值，缺少参考值时采用项目假设。" : "";
    $("component-scale-note").textContent = project.scaleCalibrated ? "图纸尺寸按当前比例换算。" : "比例待校准，尺寸暂用图纸像素。";
  }

  function readComponentForm() {
    const values = {};
    for (const input of $("component-fields").querySelectorAll("[data-component-field]")) {
      let value = input.value;
      if (input.type === "number") value = value === "" ? null : input.value === input.dataset.initial ?
        Number(input.dataset.raw) : input.valueAsNumber / Number(input.dataset.factor);
      values[input.dataset.componentField] = value;
    }
    const item = {...formComponent, name:$("component-name").value, status:$("component-status").value,
      evidence:$("component-evidence").value};
    for (const key of ["x", "y", "width", "depth", "angle", "seats", "wallId", "offset", "state", "material", "thickness"]) {
      if (Object.hasOwn(values, key)) item[key] = values[key];
    }
    if (!ComponentModel.types[item.type].seats) delete item.seats;
    if (Object.hasOwn(values, "aX")) {
      item.a = {x:values.aX, y:values.aY};
      item.b = {x:values.bX, y:values.bY};
    }
    if (Object.hasOwn(values, "hinge")) item.hinge = values.hinge || null;
    if (Object.hasOwn(values, "swing")) item.swing = values.swing || null;
    if (Object.hasOwn(values, "sourceDetail")) item.sourceDetail = values.sourceDetail === "true";
    if (Object.hasOwn(values, "5")) item.lossDb = Object.fromEntries(ComponentModel.bands.map(band => [band, values[band]]));
    return item;
  }

  function openComponent(id) {
    const item = getComponent(id);
    if (!item) return;
    editedComponent = id;
    formComponent = structuredClone(item);
    const kind = ComponentModel.family(item);
    const type = $("component-type");
    type.replaceChildren(...Object.entries(ComponentModel.types).filter(([, spec]) => spec.family === kind)
      .map(([value, spec]) => new Option(spec.label, value)));
    type.value = item.type;
    $("component-name").value = item.name;
    $("component-status").value = item.status;
    $("component-evidence").value = item.evidence;
    $("duplicate-component").hidden = kind !== "furniture";
    const children = kind === "wall" ? ComponentModel.plan(project.components).walls.get(id).members.length : 0;
    $("delete-component").textContent = children ? "删除墙和 " + children + " 个开口" : "删除组件";
    $("component-error").textContent = "";
    componentFormFields(item);
    if (!$("component-dialog").open) $("component-dialog").showModal();
  }

  function initComponents() {
    const flyout = $("component-library-dialog");
    const btn = $("component-library");
    btn.addEventListener("click", () => {
      if (flyout.open) { flyout.close(); return; }
      buildCatalogGrid();
      $("component-search").value = "";
      searchComponents();
      flyout.show();
      btn.setAttribute("aria-pressed", "true");
      $("component-search").focus({preventScroll:true});
    });
    flyout.addEventListener("close", () => btn.setAttribute("aria-pressed", "false"));
    $("component-tab-catalog")?.addEventListener("click", () => setLibraryTab("catalog"));
    $("component-tab-placed")?.addEventListener("click", () => setLibraryTab("placed"));
    $("component-search").addEventListener("input", searchComponents);
    $("component-catalog-grid")?.addEventListener("keydown", event => {
      const cards = [...$("component-catalog-grid").querySelectorAll(".catalog-card:not([hidden])")];
      const idx = cards.indexOf(document.activeElement);
      if (idx < 0) return;
      const delta = {ArrowRight:1, ArrowLeft:-1, ArrowDown:3, ArrowUp:-3}[event.key];
      if (!delta) return;
      event.preventDefault();
      cards[Math.max(0, Math.min(cards.length - 1, idx + delta))]?.focus();
    });
    $("reshape-component").addEventListener("click", () => beginComponentPlacement(getComponent(editedComponent).type, editedComponent));
    $("duplicate-component").addEventListener("click", () => beginComponentPlacement(getComponent(editedComponent).type, editedComponent, true));
    $("component-type").addEventListener("change", () => {
      const next = readComponentForm();
      const prevSpec = ComponentModel.types[next.type];
      const wasPassage = next.type === "door.opening";
      next.type = $("component-type").value;
      const spec = ComponentModel.types[next.type];
      const kind = spec.family;
      if (kind === "wall") next.material = spec.material;
      else if (spec.defaultMaterial && (!next.material || next.material === "unknown" || next.material === prevSpec.defaultMaterial)) {
        next.material = spec.defaultMaterial;
      }
      if (spec.seats) {
        if (!Number.isInteger(next.seats) || next.seats < spec.seats.min || next.seats > spec.seats.max)
          next.seats = spec.seats.default;
      } else delete next.seats;
      if (next.type === "door.opening") next.state = "open";
      else if (wasPassage) next.state = "unknown";
      formComponent = next;
      componentFormFields(next);
    });
    $("component-form").addEventListener("submit", event => {
      event.preventDefault();
      try { replaceComponent(readComponentForm()); $("component-dialog").close(); }
      catch (error) { $("component-error").textContent = error.message; }
    });
    $("delete-component").addEventListener("click", () => {
      try {
        componentChanges(project.components.filter(x => x.id !== editedComponent && x.wallId !== editedComponent));
        $("component-dialog").close();
        notice("已删除组件，可撤销。");
      } catch (error) { $("component-error").textContent = error.message; }
    });
  }
