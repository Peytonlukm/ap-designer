  let componentPlacement = null, editedComponent = "", formComponent = null;
  let renderedComponents = null, renderedComponentBase = null;

  const getComponent = id => project.components.find(item => item.id === id);
  const componentLine = (a, b, attrs) => svg("line",{x1:a.x,y1:a.y,x2:b.x,y2:b.y,...attrs});
  const localPoint = (x, y) => ({x,y});

  function drawDoor(group, item, width, style) {
    const unknownSwing = ComponentModel.hinged(item) && (!item.swing || (item.type === "door.single" && !item.hinge));
    if (item.type === "door.unknown" || (item.type !== "door.opening" && unknownSwing)) {
      group.append(componentLine(localPoint(0,0),localPoint(width,0),{...style,"stroke-dasharray":"3 3"}));
    }
    const jamb = Math.min(3,width*.15);
    for (const x of [0,width]) group.append(componentLine(localPoint(x,-jamb),localPoint(x,jamb),style));
    if (item.type==="door.sliding") {
      group.append(componentLine(localPoint(0,1.8),localPoint(width*.57,1.8),style),
        componentLine(localPoint(width*.43,-1.8),localPoint(width,-1.8),style));
    } else if (item.type==="door.roller") {
      group.append(svg("path",{...style,d:"M 0 -2.4 H "+width+" M 0 0 H "+width+" M 0 2.4 H "+width}));
    }
    if (!ComponentModel.hinged(item) || unknownSwing) return;
    const side = item.swing === "left" ? -1 : 1;
    const double = item.type === "door.double";
    const leaves = double ? [[0,1],[width,-1]] : item.hinge === "a" ? [[0,1]] : [[width,-1]];
    const radius = double ? width/2 : width;
    for (const [x,direction] of leaves) {
      const tip = side*radius;
      group.append(componentLine(localPoint(x,0),localPoint(x,tip),style),
        svg("path",{...style,d:"M "+(x+direction*radius)+" 0 A "+radius+" "+radius+
          " 0 0 "+(side*direction>0?1:0)+" "+x+" "+tip}));
    }
  }

  function drawFacility(group,item,spec) {
    const {width:w,depth:d}=item;
    const x=-w/2,y=-d/2;
    if (item.sourceDetail && (base==="source" || (!FloorLayout.redraw && !FloorLayout.legacyId))) {
      group.append(svg("rect",{x,y,width:w,height:d,fill:"transparent",stroke:spec.stroke,
        "stroke-opacity":.55,"stroke-width":1,"stroke-dasharray":"4 3"}));
      return;
    }
    const line={fill:"none",stroke:spec.stroke,"stroke-width":1};
    if (item.detailLines?.length) {
      group.append(svg("rect",{x,y,width:w,height:d,fill:"transparent"}),
        ...item.detailLines.map(points=>svg("polyline",{...line,
          points:points.map(([u,v])=>[x+u*w,y+v*d].join(",")).join(" ")})));
      return;
    }
    group.append(svg("rect",{x,y,width:w,height:d,...line,fill:spec.fill}));
    if (item.type==="facility.stair") {
      for (let step=1;step<10;step++) {
        const at=y+step*d/10;
        group.append(componentLine(localPoint(x,at),localPoint(-x,at),line));
      }
    } else if (item.type==="facility.lift") {
      group.append(svg("rect",{x:x*.78,y:y*.74,width:w*.78,height:d*.7,...line}),
        componentLine(localPoint(0,-y*.4),localPoint(0,-y*.74),line));
    } else if (item.type==="facility.shaft") {
      group.append(svg("path",{...line,d:"M "+x+" "+y+" L "+(-x)+" "+(-y)+" M "+(-x)+" "+y+" L "+x+" "+(-y)}));
    } else {
      group.append(svg("path",{...line,d:"M 0 "+(-y*.74)+" V "+(y*.74)+
        " M "+(x*.3)+" "+(y*.38)+" L 0 "+(y*.74)+" "+(-x*.3)+" "+(y*.38)}));
    }
  }

  function drawBox(group, item, spec) {
    const {width:w,depth:d} = item;
    const style = {fill:spec.fill,stroke:spec.stroke,"stroke-width":1.05};
    const box = (x,y,width,height,attrs={}) => svg("rect",{...style,x,y,width,height,...attrs});
    if (spec.family==="facility") { drawFacility(group,item,spec); return; }
    if (item.type==="column.round") {
      group.append(svg("ellipse",{...style,cx:0,cy:0,rx:w/2,ry:d/2}));
      return;
    }
    if (item.type === "furniture.meeting") {
      const perSide = Math.ceil(item.seats/2), chair = Math.min(w/perSide*.65,d*.19);
      group.append(box(-w/2,-d*.27,w,d*.54,{rx:Math.min(w,d)*.08}));
      for (let i=0; i<item.seats; i++) {
        const side = i<perSide ? -1 : 1;
        const count = side<0?perSide:item.seats-perSide;
        const index = i%perSide, x = -w/2+(index+.5)*w/count-chair/2;
        group.append(box(x,side*d*.39-chair/2,chair,chair,{rx:chair*.19,fill:"#fff"}));
      }
      return;
    }
    group.append(box(-w/2,-d/2,w,d,{rx:["furniture.sofa","furniture.chair"].includes(item.type)?Math.min(w,d)*.13:0}));
    if (item.type === "desk.single") {
      const seat = Math.min(w*.36,d*.55);
      group.append(box(-seat/2,d/2+seat*.12,seat,seat,{rx:seat*.24,fill:"#fff"}));
    } else if (["furniture.booth","furniture.sofa","furniture.chair","furniture.rack"].includes(item.type)) {
      group.append(componentLine(localPoint(-w*.4,-d*.22),localPoint(w*.4,-d*.22),style));
    } else if (["furniture.counter","furniture.storage"].includes(item.type)) {
      group.append(componentLine(localPoint(0,-d/2),localPoint(0,d/2),style));
    }
  }

  function drawComponent(item, plan) {
    const spec = ComponentModel.types[item.type];
    const group = svg("g",{"data-component":item.id,"data-component-type":item.type,class:"plan-component"});
    group.append(svg("title",{},item.name+" · "+spec.label+(ComponentModel.needsReview(item)?" · 待确认":"")));
    const style = {stroke:spec.stroke,fill:"none","stroke-width":1.15,"stroke-linecap":"round"};
    if (spec.family === "wall") {
      const thickness=item.thickness??2.8;
      const overSource=!FloorLayout.redraw && !FloorLayout.legacyId;
      for (const span of plan.walls.get(item.id).spans) {
        group.append(componentLine(span.a,span.b,{...style,"stroke-width":overSource?Math.min(thickness,2.4):thickness,
          "stroke-linecap":"butt",...(spec.dash?{"stroke-dasharray":spec.dash}:{})}));
        group.append(componentLine(span.a,span.b,{class:"component-hit",stroke:"transparent","stroke-width":10}));
      }
    } else if (ComponentModel.attached(item)) {
      const {a,b,angle,thickness} = plan.openings.get(item.id);
      const width = distance(a,b);
      const marker = svg("g",{transform:"translate("+a.x+" "+a.y+") rotate("+angle+")"});
      if (spec.family === "window") {
        const height = Math.max(3,thickness??4);
        marker.append(svg("rect",{x:0,y:-height/2,width,height,fill:spec.fill,stroke:spec.stroke,"stroke-width":.9}),
          componentLine(localPoint(0,0),localPoint(width,0),{...style,"stroke-width":.75}));
      } else drawDoor(marker,item,width,style);
      marker.append(componentLine(localPoint(0,0),localPoint(width,0),{class:"component-hit",stroke:"transparent","stroke-width":11}));
      group.append(marker);
    } else {
      const shape=svg("g",{transform:"translate("+item.x+" "+item.y+") rotate("+item.angle+")"});
      drawBox(shape,item,spec);
      group.append(shape);
    }
    return group;
  }

  function renderComponents(force = false) {
    if (renderedComponents !== project.components || renderedComponentBase !== base || force) {
      const structure=document.createDocumentFragment(), furniture=document.createDocumentFragment(),
        facilities=document.createDocumentFragment();
      const plan=ComponentModel.plan(project.components);
      for (const item of project.components) {
        const kind=ComponentModel.family(item);
        const layer=kind==="facility"?facilities:kind==="furniture"?furniture:structure;
        layer.append(drawComponent(item,plan));
      }
      $("component-facility-layer").replaceChildren(facilities);
      $("component-structure-layer").replaceChildren(structure);
      $("component-furniture-layer").replaceChildren(furniture);
      renderedComponents=project.components;
      renderedComponentBase=base;
    }
    const show=$("show-components").checked;
    $("component-facility-layer").style.display=show?"":"none";
    $("component-structure-layer").style.display=show?"":"none";
    $("component-furniture-layer").style.display=show && $("show-furniture").checked?"":"none";
    const draft=$("component-draft");
    const anchor=componentPlacement?.anchor;
    draft.replaceChildren(...(anchor?[svg("circle",{cx:anchor.x,cy:anchor.y,r:3.5,fill:"#fff",stroke:"#187468"})]:[]));
  }

  function componentChanges(items) {
    const next=ComponentModel.normalize(items,bounds);
    const before=structuredClone(project);
    project.components=next;
    try { commit(before); }
    catch (error) { project=before; throw error; }
    render();
  }

  function replaceComponent(item) {
    componentChanges(project.components.map(row => row.id===item.id?item:row));
  }

  function searchComponents() {
    const key=$("component-search").value.trim().toLowerCase();
    const entries=project.components.filter(item=>(item.name+" "+ComponentModel.types[item.type].label)
      .toLowerCase().includes(key));
    $("component-list").replaceChildren(...entries.map(item=>{
      const button=element("button","","radio-row");
      button.type="button";
      button.dataset.componentRow=item.id;
      button.append(element("span",item.name,"object-name"),
        element("small",ComponentModel.needsReview(item)?"待确认":ComponentModel.types[item.type].label));
      button.addEventListener("click",()=>{$("component-library-dialog").close();openComponent(item.id);});
      return button;
    }));
    if (!entries.length) $("component-list").append(element("p",key?"没有匹配的组件。":"本图还没有标准组件。","empty"));
  }

  function clearComponentPlacement() {
    componentPlacement=null;
  }

  function beginComponentPlacement(type, id = "", copy = false) {
    if (ComponentModel.attached({type}) && !project.components.some(x=>ComponentModel.family(x)==="wall")) {
      notice("放置门窗前，请先在图上放置一段标准墙。");
      return;
    }
    for (const key of ["component-library-dialog","component-dialog"]) if ($(key).open) $(key).close();
    setMode("component-place");
    componentPlacement={type,id,copy,anchor:null,wallId:"",start:0};
    $("show-components").checked=true;
    if (ComponentModel.family({type})==="furniture") $("show-furniture").checked=true;
    $("mode-tip").textContent=copy?"点击新位置摆放副本。按 Esc 取消。":
      ComponentModel.attached({type})?"在宿主墙上依次选开口两端。按 Esc 取消。":
        typesPlacementHint(type);
    renderComponents();
    map.focus({preventScroll:true});
  }

  function typesPlacementHint(type) {
    return ComponentModel.family({type})==="wall"?"依次点击墙体两端。按 Esc 取消。":
      "依次点击外形的两个对角。按 Esc 取消。";
  }

  function nearestComponentWall(p) {
    let found=null, tolerance=15/map.getScreenCTM().a;
    for (const {item,axes} of ComponentModel.plan(project.components).walls.values()) {
      const offset=Math.max(0,Math.min(axes.length,ComponentModel.station(item,p)));
      const onWall=ComponentModel.along(item,offset,axes), deviation=distance(p,onWall);
      if (deviation<=tolerance) { found={wallId:item.id,offset,onWall}; tolerance=deviation; }
    }
    return found;
  }

  function placeComponent(p) {
    if (!componentPlacement) return;
    const step=componentPlacement;
    const previous=step.id ? getComponent(step.id) : null;
    const spec=ComponentModel.types[step.type];
    if (!inside(p)) { notice("请在图纸范围内选点。"); return; }
    const item=previous?{...previous}:{id:newId("component"),type:step.type,name:nextName(spec.label,project.components)};
    if (step.copy) {
      Object.assign(item,{id:newId("component"),name:nextName(spec.label,project.components),x:p.x,y:p.y});
    } else if (ComponentModel.attached(item)) {
      if (!step.anchor) {
        const nearest=nearestComponentWall(p);
        if (!nearest) { notice("请在标准墙上选择开口端点。"); return; }
        Object.assign(step,{wallId:nearest.wallId,start:nearest.offset,anchor:nearest.onWall});
        $("mode-tip").textContent="点击同一面墙上的另一端。按 Esc 取消。";
        renderComponents();
        return;
      }
      const wall=getComponent(step.wallId);
      const end=Math.max(0,Math.min(ComponentModel.basis(wall).length,ComponentModel.station(wall,p)));
      Object.assign(item,{wallId:wall.id,offset:(step.start+end)/2,width:Math.abs(step.start-end)});
    } else if (!step.anchor) {
      step.anchor={x:p.x,y:p.y};
      renderComponents();
      return;
    } else if (spec.family==="wall") {
      Object.assign(item,{a:step.anchor,b:{x:p.x,y:p.y}});
    } else {
      Object.assign(item,{x:(p.x+step.anchor.x)/2,y:(p.y+step.anchor.y)/2,
        width:Math.abs(p.x-step.anchor.x),depth:Math.abs(p.y-step.anchor.y),angle:0});
    }
    try {
      if (previous && !step.copy) replaceComponent(item);
      else componentChanges([...project.components,item]);
      setMode("select");
      openComponent(item.id);
    } catch (error) { notice(error.message); }
  }

  function movement(item, start, p) {
    const dx=p.x-start.x, dy=p.y-start.y;
    if (!ComponentModel.attached(item)) return {dx,dy};
    const wall=getComponent(item.wallId), axes=ComponentModel.basis(wall);
    const along=dx*axes.cos+dy*axes.sin;
    return {dx:along*axes.cos,dy:along*axes.sin,along};
  }

  function previewComponentMove(drag, p) {
    const item=getComponent(drag.componentId);
    const {dx,dy}=movement(item,drag.componentStart,p);
    const ids=ComponentModel.family(item)==="wall"?
      [item.id,...ComponentModel.plan(project.components).walls.get(item.id).members.map(x=>x.id)]:[item.id];
    for (const id of ids) map.querySelector('[data-component="'+id+'"]')?.setAttribute("transform","translate("+dx+" "+dy+")");
  }

  function finishComponentMove(drag, p) {
    const original=getComponent(drag.componentId);
    if (!drag.moved) { openComponent(original.id); return; }
    const {dx,dy,along}=movement(original,drag.componentStart,p);
    const item={...original};
    if (ComponentModel.attached(item)) item.offset+=along;
    else if (ComponentModel.family(item)==="wall") {
      item.a={x:item.a.x+dx,y:item.a.y+dy};
      item.b={x:item.b.x+dx,y:item.b.y+dy};
    } else { item.x+=dx; item.y+=dy; }
    try { replaceComponent(item); }
    catch (error) { renderComponents(true); notice(error.message); }
  }

  const measuredKeys = new Set(["width","depth","offset","thickness"]);

  function field(container, key, label, value, options = null) {
    const wrapper=element("div","","field");
    const name=element("label",label), control=document.createElement(options?"select":"input");
    name.htmlFor=control.id="component-"+key;
    control.dataset.componentField=key;
    if (options) {
      for (const [item,text] of options) control.add(new Option(text,item));
      control.value=value ?? "";
    } else {
      control.type="number";
      control.step="any";
      const factor=project.scaleCalibrated && measuredKeys.has(key)?project.rfSettings.metresPerPixel:1;
      control.value=value==null?"":String(Number((value*factor).toFixed(8)));
      control.dataset.factor=String(factor);
      if (value!=null) control.dataset.raw=String(value);
      control.dataset.initial=control.value;
      control.required=!["thickness","2.4","5","6"].includes(key);
    }
    wrapper.append(name,control);
    container.append(wrapper);
  }

  function componentFormFields(item) {
    const fields=$("component-fields");
    fields.replaceChildren();
    const kind=ComponentModel.family(item);
    const unit=project.scaleCalibrated?" (m)":" (图纸 px)";
    if (kind==="wall") {
      for (const [key,label] of [["a","起点"],["b","终点"]]) {
        field(fields,key+"X",label+" X (图纸 px)",item[key].x);
        field(fields,key+"Y",label+" Y (图纸 px)",item[key].y);
      }
      field(fields,"thickness","墙厚"+unit,item.thickness);
    } else if (ComponentModel.attached(item)) {
      const hosts=project.components.filter(x=>ComponentModel.family(x)==="wall").map(x=>[x.id,x.name]);
      field(fields,"wallId","宿主墙",item.wallId,hosts);
      field(fields,"offset","沿墙中心距"+unit,item.offset);
      field(fields,"width","开口宽度"+unit,item.width);
      if (kind==="door" && item.type!=="door.opening")
        field(fields,"state","门状态",item.state,[["unknown","待确认"],["open","开门"],["closed","关门"]]);
      if (item.type==="door.single")
        field(fields,"hinge","合页端",item.hinge,[["","待确认"],["a","墙起点端"],["b","墙终点端"]]);
      if (ComponentModel.hinged(item))
        field(fields,"swing","开启侧",item.swing,[["","待确认"],["left","沿墙向左"],["right","沿墙向右"]]);
    } else {
      field(fields,"x","中心 X (图纸 px)",item.x);
      field(fields,"y","中心 Y (图纸 px)",item.y);
      field(fields,"width","宽度"+unit,item.width);
      field(fields,"depth","进深"+unit,item.depth);
      field(fields,"angle","朝向 (°)",item.angle);
      if (item.type==="furniture.meeting") field(fields,"seats","座位数",item.seats??8);
      if (kind==="facility") field(fields,"sourceDetail","底图细节",String(item.sourceDetail??false),
        [["false","绘制标准符号"],["true","保留原图线稿"]]);
    }
    const affectsRf=ComponentModel.rfComponent(item) && item.type!=="door.opening";
    if (affectsRf) {
      const allowed=ComponentModel.optionsFor(item).map(key=>[key,RfCore.materials[key].label]);
      field(fields,"material","射频材质",item.material??allowed[0][0],allowed);
      for (const band of ComponentModel.bands) field(fields,band,band+" GHz 衰减 (dB)",item.lossDb?.[band]);
    }
    $("component-model-note").textContent=affectsRf?
      "衰减留空时采用所选材质的参考值，缺少参考值时采用项目假设。":"";
    $("component-scale-note").textContent=project.scaleCalibrated?"图纸尺寸按当前比例换算。":"比例待校准，尺寸暂用图纸像素。";
  }

  function readComponentForm() {
    const values={};
    for (const input of $("component-fields").querySelectorAll("[data-component-field]")) {
      let value=input.value;
      if (input.type==="number") value=value===""?null:input.value===input.dataset.initial?
        Number(input.dataset.raw):input.valueAsNumber/Number(input.dataset.factor);
      values[input.dataset.componentField]=value;
    }
    const item={...formComponent,name:$("component-name").value,status:$("component-status").value,
      evidence:$("component-evidence").value};
    for (const key of ["x","y","width","depth","angle","seats","wallId","offset","state","material","thickness"]) {
      if (Object.hasOwn(values,key)) item[key]=values[key];
    }
    if (Object.hasOwn(values,"aX")) {
      item.a={x:values.aX,y:values.aY};
      item.b={x:values.bX,y:values.bY};
    }
    if (Object.hasOwn(values,"hinge")) item.hinge=values.hinge||null;
    if (Object.hasOwn(values,"swing")) item.swing=values.swing||null;
    if (Object.hasOwn(values,"sourceDetail")) item.sourceDetail=values.sourceDetail==="true";
    if (Object.hasOwn(values,"5")) item.lossDb=Object.fromEntries(ComponentModel.bands.map(band=>[band,values[band]]));
    return item;
  }

  function openComponent(id) {
    const item=getComponent(id);
    if (!item) return;
    editedComponent=id;
    formComponent=structuredClone(item);
    const kind=ComponentModel.family(item);
    const type=$("component-type");
    type.replaceChildren(...Object.entries(ComponentModel.types).filter(([,spec])=>spec.family===kind)
      .map(([value,spec])=>new Option(spec.label,value)));
    type.value=item.type;
    $("component-name").value=item.name;
    $("component-status").value=item.status;
    $("component-evidence").value=item.evidence;
    $("duplicate-component").hidden=kind!=="furniture";
    const children=kind==="wall"?ComponentModel.plan(project.components).walls.get(id).members.length:0;
    $("delete-component").textContent=children?"删除墙和 "+children+" 个开口":"删除组件";
    $("component-error").textContent="";
    componentFormFields(item);
    if (!$("component-dialog").open) $("component-dialog").showModal();
  }

  function initComponents() {
    const groups={wall:"墙体",door:"门与开口",window:"窗",column:"结构柱",facility:"固定设施",furniture:"工位与家具"};
    $("component-add-type").replaceChildren(...Object.entries(groups).map(([kind,label])=>{
      const group=document.createElement("optgroup");
      group.label=label;
      for (const [value,spec] of Object.entries(ComponentModel.types)) {
        if (spec.family===kind) group.append(new Option(spec.label,value));
      }
      return group;
    }));
    $("component-library").addEventListener("click",()=>{
      $("component-search").value="";
      searchComponents();
      $("component-library-dialog").showModal();
    });
    $("component-search").addEventListener("input",searchComponents);
    $("place-component").addEventListener("click",()=>beginComponentPlacement($("component-add-type").value));
    $("reshape-component").addEventListener("click",()=>beginComponentPlacement(getComponent(editedComponent).type,editedComponent));
    $("duplicate-component").addEventListener("click",()=>beginComponentPlacement(getComponent(editedComponent).type,editedComponent,true));
    $("component-type").addEventListener("change",()=>{
      const next=readComponentForm();
      const wasPassage=next.type==="door.opening";
      next.type=$("component-type").value;
      const kind=ComponentModel.family(next);
      if (kind==="wall") next.material=ComponentModel.types[next.type].material;
      if (next.type==="door.opening") next.state="open";
      else if (wasPassage) next.state="unknown";
      formComponent=next;
      componentFormFields(next);
    });
    $("component-form").addEventListener("submit",event=>{
      event.preventDefault();
      try { replaceComponent(readComponentForm()); $("component-dialog").close(); }
      catch (error) { $("component-error").textContent=error.message; }
    });
    $("delete-component").addEventListener("click",()=>{
      try {
        componentChanges(project.components.filter(x=>x.id!==editedComponent && x.wallId!==editedComponent));
        $("component-dialog").close();
        notice("已删除组件，可撤销。");
      } catch (error) { $("component-error").textContent=error.message; }
    });
  }
