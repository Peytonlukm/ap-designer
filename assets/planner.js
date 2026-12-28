(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const format = "ap-designer-project";
  const kind = "application/json";
  const coordinateSystem = "source-image-pixels";
  const stem = text => text.replace(/[<>:"/\\|?*]/g, "_").trim() || "AP Designer";
  const idOf = () => "floor-" + crypto.randomUUID();
  const jsonForHtml = value => JSON.stringify(value).replace(/</g, "\\u003c");
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[ch]);
  const xml = new DOMParser();
  const sourcePattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
  const editor = new TextDecoder().decode(Uint8Array.from(atob($("editor-template").textContent.trim()), ch=>ch.charCodeAt(0)));
  const page = document.documentElement.cloneNode(true);
  const frames = new Map();
  let state, queuedImport = [], importing = false, resetting = false, pendingReset = "", noticeTimer, draftTimer, draftDB, draftKey;
  let draftGeneration = null;
  let writeQueue = Promise.resolve();

  function notice(message) {
    $("status").textContent = message;
    $("status").hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(()=>$("status").hidden=true,4600);
  }

  function makeElement(tag, text = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function number(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 1000000)
      throw new Error("图纸包含无效的坐标或数值。");
    return value;
  }

  function rectangle(value, names, sides = false) {
    const result = Object.fromEntries(names.map(key=>[key,number(value?.[key])]));
    if (sides ? result.left>=result.right || result.top>=result.bottom : result.width<=0 || result.height<=0)
      throw new Error("图纸边界无效。");
    return result;
  }

  function list(value, max, name) {
    if (!Array.isArray(value) || value.length>max) throw new Error(name+"数据无效或数量超限。");
    return value;
  }

  function boxOK(value) {
    return Array.isArray(value) && value.length===4 && value.every(x=>Number.isFinite(x) && Math.abs(x)<=1000000)
      && value[2]>value[0] && value[3]>value[1];
  }

  function normalizeRoom(room) {
    const shape = String(room?.shape??"");
    const coordinates=shape.trim().split(/[\s,]+/).map(Number);
    if (!/^[-+\d.,eE\s]+$/.test(shape) || shape.length>24000 || !room.id || !room.name ||
        coordinates.length<6 || coordinates.length%2!==0 || !coordinates.every(Number.isFinite))
      throw new Error("房间标注无效。");
    return {id:String(room.id).slice(0,80),name:String(room.name).slice(0,80),kind:String(room.kind||"区域").slice(0,40),
      note:String(room.note||"").slice(0,500),x:number(room.x),y:number(room.y),shape};
  }

  function normalizeAnnotation(annotation) {
    const type=annotation?.type;
    if (!["outline","axis","dimension","entry"].includes(type)) throw new Error("底图标注类型无效。");
    const point = p => ({x:number(p?.x),y:number(p?.y)});
    const points=list(annotation.points,100,"底图标注").map(point);
    if (points.length < (type==="outline"?3:2)) throw new Error("底图标注缺少坐标。");
    return {type,points,name:String(annotation.name??"").slice(0,80),
      label:annotation.label ? point(annotation.label) : null};
  }

  function normalizeFloor(floor) {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(floor?.id??"") || typeof floor.name!=="string" || !floor.name.trim())
      throw new Error("图纸标识或名称无效。");
    const {width,height,...origin} = rectangle(floor.frame,["x","y","width","height"]);
    if (width>3000 || height>3000) throw new Error("图纸坐标范围过大，请先缩放底图。");
    const sides=["left","top","right","bottom"];
    const bounds = rectangle(floor.bounds,sides,true), footprint = rectangle(floor.footprint,sides,true);
    const source = rectangle(floor.source,["x","y","width","height"]);
    if (!sourcePattern.test(floor.source.href??"") || floor.source.href.length>32*1024*1024)
      throw new Error("原图应为已内嵌的 PNG、JPEG 或 WebP。");
    const metres = floor.metresPerPixel;
    if (metres!==null && (typeof metres!=="number" || metres<.001 || metres>5 || !Number.isFinite(metres)))
      throw new Error("比例应为每像素 .001 至 5 米，未知比例填写 null。");
    const excluded = list(floor.excluded??[],100,"覆盖排除区");
    if (!excluded.every(boxOK)) throw new Error("覆盖排除区无效。");
    const project = floor.project??{schemaVersion:5,coordinateSystem,aps:[],wires:[]};
    if (project.coordinateSystem!==coordinateSystem || ![1,2,3,4,5].includes(project.schemaVersion))
      throw new Error("工程坐标或版本不兼容。");
    const normalizedProject = {...project,planId:floor.id,
      aps:list(project.aps,2000,"AP"),wires:list(project.wires,2000,"布线")};
    const baseComponents = list(floor.baseComponents ?? normalizedProject.components ?? [], 2500, "初始组件");
    return {
      id:floor.id,name:floor.name.trim().slice(0,80),frame:{...origin,width,height},bounds,footprint,excluded,
      metresPerPixel:metres,source:{...source,href:floor.source.href},
      rooms:list(floor.rooms??[],500,"房间").map(normalizeRoom),
      walls:list(floor.walls??[],500,"墙体"),
      baseComponents:structuredClone(baseComponents),
      annotations:list(floor.annotations??[],500,"底图标注").map(normalizeAnnotation),
      redraw:floor.redraw===true,
      legacyId:typeof floor.legacyId==="string"?floor.legacyId:"",
      legacyArt:typeof floor.legacyArt==="string"?floor.legacyArt.slice(0,2000000):"",
      project:normalizedProject,view:normalizeView(floor.view,width,height)
    };
  }

  function normalizeView(value, width, height) {
    const v=value?.frame;
    if (!v) return null;
    const finite=["x","y","width","height"].every(k=>Number.isFinite(v[k])&&Math.abs(v[k])<=1000000);
    if (!finite || v.width<width/12 || v.width>width*12 || v.height<height/12 || v.height>height*12)
      return null;
    return {frame:{x:v.x,y:v.y,width:v.width,height:v.height},base:value.base,panel:value.panel,layers:value.layers};
  }

  function normalizeState(value) {
    if (value?.kind!==format || value.schemaVersion!==1 ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(value.documentId??"")) throw new Error("此文件不是 AP Designer 工程。");
    const floors=list(value.floors,30,"图纸").map(normalizeFloor);
    if (new Set(floors.map(f=>f.id)).size!==floors.length) throw new Error("存在重复图纸 ID。");
    return {kind:format,schemaVersion:1,documentId:value.documentId,title:String(value.title||"AP 规划").slice(0,120),
      floors,activeFloorId:floors.some(f=>f.id===value.activeFloorId)?value.activeFloorId:floors[0]?.id??null};
  }

  function rectMarkup(box) {
    return ["x","y","width","height"].map(key=>key+'="'+box[key]+'"').join(" ");
  }

  function imageMarkup(source, id = "") {
    return '<image '+(id?'id="'+id+'" ':"")+rectMarkup(source)+' href="'+escape(source.href)+'"/>';
  }

  const svgTags=new Set(["defs","clipPath","g","rect","path","line","polyline","polygon","circle","ellipse","text","tspan","title","use"]);
  const svgAttributes=new Set(["id","class","x","y","x1","y1","x2","y2","cx","cy","r","rx","ry","width","height",
    "points","d","transform","fill","fill-opacity","stroke","stroke-width","stroke-opacity","stroke-dasharray",
    "stroke-linecap","stroke-linejoin","text-anchor","dominant-baseline","font-size","opacity","clip-path","href"]);

  function safeSvgMarkup(node) {
    if (node.nodeType===Node.TEXT_NODE) return escape(node.textContent);
    if (node.nodeType!==Node.ELEMENT_NODE || !svgTags.has(node.localName)) return "";
    const attributes=[];
    for (const attr of node.attributes) {
      const key=attr.localName, value=attr.value;
      if (!svgAttributes.has(key)) continue;
      if (key==="href" && !/^#[A-Za-z][\w.-]*$/.test(value)) continue;
      if (key==="clip-path" && !/^url\(#[A-Za-z][\w.-]*\)$/.test(value)) continue;
      if ((key==="fill"||key==="stroke") && !/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/.test(value)) continue;
      attributes.push(key+'="'+escape(value)+'"');
    }
    return "<"+node.localName+(attributes.length?" "+attributes.join(" "):"")+">"+
      [...node.childNodes].map(safeSvgMarkup).join("")+"</"+node.localName+">";
  }

  function legacyVector(raw) {
    const doc=xml.parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+raw+'</svg>',"image/svg+xml");
    if (doc.querySelector("parsererror") || !doc.querySelector("#plan-vector")) throw new Error("旧工程的矢量底图无法读取。");
    return [...doc.documentElement.children].map(safeSvgMarkup).join("");
  }

  function annotationArt({type,points,name,label}) {
    const coordinates=points.map(p=>p.x+","+p.y).join(" ");
    const outline=type==="outline";
    const anchor=label??points[Math.floor(points.length/2)];
    const text=name?'<text x="'+anchor.x+'" y="'+(anchor.y-4)+'" text-anchor="middle" font-size="10" fill="#3e4c59" stroke="#fff" stroke-width="2.5" paint-order="stroke">'+escape(name)+'</text>':"";
    const line='<'+(outline?"polygon":"polyline")+' points="'+coordinates+'" fill="'+(outline?"#f3f5f8":"none")+
      '" stroke="#7b8794" stroke-width="1"'+(type==="axis"?' stroke-dasharray="4 4"':"")+'/>';
    if (type!=="entry") return {line,text};
    const tip=points.at(-1), previous=points.at(-2);
    const angle=Math.atan2(tip.y-previous.y,tip.x-previous.x)*180/Math.PI;
    return {line:line+'<path d="M 0 0 L -7 -3 L -7 3 Z" fill="#3e4c59" transform="translate('+tip.x+' '+tip.y+') rotate('+angle+')"/>',text};
  }

  function floorArt(floor) {
    const paper='<rect class="paper" '+rectMarkup(floor.frame)+'/>';
    const source=imageMarkup(floor.source,"plan-source");
    if (floor.legacyArt) return paper+legacyVector(floor.legacyArt)+source;
    const rooms=floor.rooms.map(room=>'<polygon points="'+escape(room.shape)+'" fill="#f4f6f9" fill-opacity="'+
      (floor.redraw?".82":".12")+'" stroke="'+(floor.redraw?"#cfd6e0":"none")+'" stroke-width=".8"/>').join("");
    const walls=floor.walls.filter(w=>w.material!=="open").map(wall=>
      '<line x1="'+number(wall.a?.x)+'" y1="'+number(wall.a?.y)+'" x2="'+number(wall.b?.x)+'" y2="'+number(wall.b?.y)+
      '" stroke="#1f2933" stroke-width="'+(floor.redraw?2:1.15)+'" stroke-linecap="round"/>').join("");
    const labels=floor.rooms.map(room=>'<text x="'+room.x+'" y="'+room.y+
      '" text-anchor="middle" dominant-baseline="central" font-size="10.5" font-weight="600" fill="#1d2129" stroke="#fff" stroke-width="2.4" paint-order="stroke">'+
      escape(room.name)+"</text>").join("");
    const axes=[], fixtures=[], notes=[];
    for (const annotation of floor.annotations) {
      const {line,text}=annotationArt(annotation);
      if (["axis","dimension"].includes(annotation.type)) axes.push(line+text);
      else { fixtures.push(line); notes.push(text); }
    }
    const underlay=floor.redraw?"":imageMarkup(floor.source);
    return paper+'<g id="plan-vector">'+underlay+'<g id="axes">'+axes.join("")+'</g>'+rooms+walls+
      fixtures.join("")+'<g id="labels">'+labels+notes.join("")+'</g><g id="furniture"></g><g id="millwork"></g></g>'+source;
  }

  function editorDocument(floor) {
    const {source,legacyArt,project,baseComponents,...layout} = floor;
    const {x,y,width,height} = floor.frame;
    const values={VIEWBOX:[x,y,width,height].join(" "),FLOOR_ART:floorArt(floor),
      FLOOR_LAYOUT:jsonForHtml(layout),FLOOR_PROJECT:jsonForHtml(project)};
    return editor.replace(/%%(VIEWBOX|FLOOR_ART|FLOOR_LAYOUT|FLOOR_PROJECT)%%/g,(_,key)=>values[key]);
  }

  function api(record) { return record?.element.contentWindow?.APDesignerEditor; }

  function collect(floor) {
    const tools=api(frames.get(floor.id));
    if (!tools) return;
    floor.project=tools.project();
    floor.view=tools.view();
  }

  function mount(floor) {
    if (frames.has(floor.id)) return frames.get(floor.id);
    const src=editorDocument(floor);
    const iframe=makeElement("iframe");
    iframe.title=floor.name+" 规划";
    iframe.id="panel-"+floor.id;
    iframe.setAttribute("role","tabpanel");
    iframe.setAttribute("aria-labelledby","tab-"+floor.id);
    iframe.hidden=true;
    const record={element:iframe, floor, ready:false};
    record.promise=new Promise((resolve,reject)=>{
      record.resolve=resolve; record.reject=reject;
    });
    frames.set(floor.id,record);
    record.timer=setTimeout(()=>record.reject(new Error(floor.name+" 的工程数据校验失败。")),8500);
    iframe.srcdoc=src;
    $("workspace").append(iframe);
    return record;
  }

  function unload(floorId) {
    const record=frames.get(floorId);
    if (!record) return;
    clearTimeout(record.timer);
    record.element.remove();
    frames.delete(floorId);
  }

  function scaleState(floor) {
    if (!(floor.project.scaleCalibrated ?? (floor.metresPerPixel!==null))) return "待校准";
    return floor.project.scaleReference ? "比例估算" : "已校准";
  }

  function renderTabs(focus = false) {
    const current=state.activeFloorId;
    $("project-title").textContent=state.title;
    $("tabs").replaceChildren(...state.floors.map(floor=>{
      const tab=makeElement("button",floor.name);
      tab.type="button"; tab.role="tab"; tab.id="tab-"+floor.id;
      tab.setAttribute("aria-selected",String(current===floor.id));
      tab.setAttribute("aria-controls","panel-"+floor.id);
      tab.tabIndex=current===floor.id?0:-1;
      if (scaleState(floor)!=="已校准") {
        const status=makeElement("small",scaleState(floor)); status.className="pending"; tab.append(status);
      }
      tab.addEventListener("click",()=>activate(floor.id,true));
      tab.addEventListener("keydown",event=>{
        const index=state.floors.indexOf(floor);
        const end=state.floors.length-1;
        const target={ArrowLeft:index===0?end:index-1,ArrowRight:index===end?0:index+1,Home:0,End:end}[event.key];
        if (target===undefined) return;
        event.preventDefault();
        activate(state.floors[target].id,true);
      });
      return tab;
    }));
    if (focus && current) $("tab-"+current)?.focus({preventScroll:true});
    if (current) $("tab-"+current)?.scrollIntoView({block:"nearest",inline:"nearest"});
    $("empty").hidden=state.floors.length>0;
    const noFloors=!state.floors.length;
    $("menu").hidden=$("more-menu").hidden=$("help-btn").hidden=noFloors;
    if ($("clear-ap-wires")) $("clear-ap-wires").disabled=noFloors;
    if ($("reset-layout")) $("reset-layout").disabled=noFloors;
  }

  function refreshTab(floor) {
    const tab=$("tab-"+floor.id);
    if (!tab) return;
    if (scaleState(floor)!==(tab.querySelector(".pending")?.textContent??"已校准"))
      renderTabs($("tabs").contains(document.activeElement));
  }

  function activate(floorId, focus = false) {
    const floor=state.floors.find(item=>item.id===floorId);
    if (!floor) { renderTabs(); return; }
    const prior=state.floors.find(item=>item.id===state.activeFloorId);
    if (prior && prior.id!==floorId) {
      api(frames.get(prior.id))?.deactivate();
      collect(prior);
    }
    state.activeFloorId=floorId;
    try {
      const record=mount(floor);
      record.element.hidden=false;
      record.promise.catch(error=>notice(error.message));
    } catch (error) { notice(error.message); }
    for (const [id,record] of frames) if (id!==floorId) record.element.hidden=true;
    renderTabs(focus);
    scheduleDraft();
  }

  function download(name, mime, body) {
    const url=URL.createObjectURL(new Blob([body],{type:mime}));
    const link=makeElement("a");
    link.download=name; link.href=url;
    document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }

  function exportProject(type) {
    if (!state) return;
    for (const floor of state.floors) collect(floor);
    const snapshot={...state,documentId:"project-"+crypto.randomUUID()};
    if (type==="html") {
      const copy=page.cloneNode(true);
      copy.querySelector("#ap-designer-data").textContent=jsonForHtml(snapshot);
      download(stem(state.title)+".html","text/html;charset=utf-8","<!doctype html>\n"+copy.outerHTML);
    } else download(stem(state.title)+".json",kind+";charset=utf-8",JSON.stringify(snapshot,null,2));
    const missing=state.floors.reduce((n,f)=>n+(f.project.imageAssets??[]).filter(a=>!a.dataUrl).length,0);
    notice("已导出 "+state.floors.length+" 张图纸"+(missing?"，仍有 "+missing+" 张照片缺失。":"。"));
  }

  function draftAccess() {
    return new Promise(resolve=>{
      let done=false;
      const finish=db=>{if(done){db?.close();return;}done=true;clearTimeout(timer);resolve(db);};
      const timer=setTimeout(()=>finish(null),1800);
      try {
        const request=indexedDB.open("ap-designer-projects",1);
        request.onupgradeneeded=()=>request.result.createObjectStore("drafts");
        request.onsuccess=()=>finish(request.result);
        request.onerror=request.onblocked=()=>finish(null);
      } catch { finish(null); }
    });
  }

  function draftRead() {
    return new Promise(resolve=>{
      if (!draftDB) { resolve(null); return; }
      const request=draftDB.transaction("drafts","readonly").objectStore("drafts").get(draftKey);
      request.onsuccess=()=>resolve(request.result??null);
      request.onerror=()=>resolve(null);
    });
  }

  function writeDraft(snapshot, reset = false) {
    return new Promise((resolve,reject)=>{
      const tx=draftDB.transaction("drafts","readwrite");
      const drafts=tx.objectStore("drafts");
      const read=drafts.get(draftKey);
      let nextGeneration;
      read.onsuccess=()=>{
        const latestGeneration=read.result?.draftGeneration??null;
        if (!reset && latestGeneration!==draftGeneration) return;
        nextGeneration=reset?crypto.randomUUID():draftGeneration;
        drafts.put({...snapshot,draftGeneration:nextGeneration},draftKey);
      };
      tx.oncomplete=()=>{
        if (nextGeneration===undefined) { resolve(false); return; }
        draftGeneration=nextGeneration;
        resolve(true);
      };
      tx.onabort=tx.onerror=()=>reject(new Error("本机草稿写入失败。"));
    });
  }

  function scheduleDraft() {
    if (!state || resetting) return;
    clearTimeout(draftTimer);
    draftTimer=setTimeout(()=>{
      if (!draftDB) {
        api(frames.get(state.activeFloorId))?.storageStatus("可保存为离线 HTML");
        return;
      }
      writeQueue=writeQueue.then(()=>resetting?true:writeDraft(state)).then(ok=>{
        if (!resetting)
          api(frames.get(state.activeFloorId))?.storageStatus(ok?"本机草稿已保存 · 原文件未更新":"草稿已由另一个页面初始化，请保存 HTML");
      }).catch(()=>{
        if (!resetting) api(frames.get(state.activeFloorId))?.storageStatus("草稿写入失败，请保存 HTML");
      });
    },200);
  }

  function embeddedProject() {
    return normalizeState(JSON.parse($("ap-designer-data").textContent));
  }

  const resetModes = {
    "ap-wires": {
      title: "确认清除所有 AP 与布线？",
      description: "将清空当前工程全部图纸中的 AP 点位与布线，但保留平面图底图、墙体布局、现场照片及比例尺校准。",
      confirm: "确认清除",
      done: "已清除所有 AP 与布线。",
      apply(current) {
        const next = structuredClone(current);
        for (const floor of next.floors) {
          floor.project.aps = [];
          floor.project.wires = [];
          if (floor.project.rfSettings?.apId) floor.project.rfSettings.apId = "";
        }
        return next;
      }
    },
    "layout": {
      title: "确认清除添加的墙体布局？",
      description: "将清除后续添加或修改的墙体、门窗、组件与手工障碍，恢复为技能输出时的初始墙体布局；已布置的 AP、布线、现场照片及比例尺校准均会保留。",
      confirm: "确认恢复",
      done: "已清除添加的墙体布局，恢复为初始底图组件。",
      apply(current) {
        const next = structuredClone(current);
        for (const floor of next.floors) {
          floor.project.components = structuredClone(floor.baseComponents ?? []);
          floor.project.rfWalls = structuredClone(floor.walls ?? []);
          if (floor.project.components.length && floor.project.componentVersion == null)
            floor.project.componentVersion = 1;
        }
        return next;
      }
    }
  };

  function openResetDialog(mode) {
    if ($("more-menu")) $("more-menu").open = false;
    const spec = resetModes[mode];
    if (!spec || !state?.floors.length || importing || resetting) return;
    pendingReset = mode;
    $("reset-title").textContent = spec.title;
    $("reset-description").textContent = spec.description;
    $("confirm-reset").textContent = spec.confirm;
    $("reset-error").textContent = "";
    $("reset-dialog").showModal();
  }

  async function confirmReset() {
    const spec = resetModes[pendingReset];
    if (!spec || !state || resetting || importing || !$("reset-dialog").open) return;
    resetting=true;
    $("confirm-reset").disabled=$("cancel-reset").disabled=true;
    $("reset-error").textContent="";
    clearTimeout(draftTimer);
    try {
      for (const floor of state.floors) collect(floor);
      const next=spec.apply(state);
      await writeQueue;
      if (draftDB) await writeDraft(next,true);
      for (const id of frames.keys()) unload(id);
      state=next;
      queuedImport=[];
      $("reset-dialog").close();
      activate(state.activeFloorId,true);
      notice(draftDB?spec.done:spec.done+"保存 HTML 可保留此次修改。");
    } catch (error) {
      $("reset-error").textContent=error.message;
    } finally {
      resetting=false;
      $("confirm-reset").disabled=$("cancel-reset").disabled=false;
    }
  }

  function scriptData(raw, id) {
    const match=raw.match(new RegExp('<script\\s+id="'+id+'"\\s+type="application/json">([\\s\\S]*?)<\\/script\\s*>','i')) ??
      raw.match(new RegExp('<script\\s+type="application/json"\\s+id="'+id+'">([\\s\\S]*?)<\\/script\\s*>','i'));
    return match ? JSON.parse(match[1]) : null;
  }

  function legacyFloor(raw, project) {
    if (project.planId!=="5f-green-scope-v1" || project.schemaVersion!==5)
      throw new Error("请选择受支持的 v12 完整可编辑 HTML。");
    const match=raw.match(/<svg id="map"[\s\S]*?<\/svg>/i);
    if (!match) throw new Error("旧工程缺少底图。请从 v12 保存完整可编辑 HTML。");
    const id=idOf();
    const doc=xml.parseFromString(match[0],"image/svg+xml");
    const map=doc.documentElement, picture=doc.querySelector("#plan-source");
    if (doc.querySelector("parsererror") || !picture) throw new Error("无法读取旧工程的原图。");
    const get=(node,keys)=>Object.fromEntries(keys.map(key=>[key,Number(node.getAttribute(key))]));
    const box=get(map.querySelector(".paper"),["x","y","width","height"]);
    const blocks=[...map.querySelectorAll("#sheet > defs, #plan-vector")].map(safeSvgMarkup).join("");
    const walls=project.rfWalls??[];
    const fixed={left:350,top:355,right:955,bottom:774};
    return normalizeFloor({id,name:"5F",frame:box,bounds:{...fixed,top:354,bottom:799},footprint:fixed,
      excluded:[[572,380,754,447],[703,448,751,513],[759,382,811,512],[911,382,955,513],[352,715,474,773]],
      source:{...get(picture,["x","y","width","height"]),href:picture.getAttribute("href")},
      rooms:scriptData(raw,"room-data")??[], walls,
      legacyId:project.planId,legacyArt:blocks,metresPerPixel:project.rfSettings?.metresPerPixel??24.3/572,
      project:{...project,scaleCalibrated:true}});
  }

  function incomingFloors(raw, name) {
    const isHtml=/\.html?$/i.test(name);
    const value=isHtml?scriptData(raw,"ap-designer-data")??scriptData(raw,"project-data"):JSON.parse(raw);
    if (value?.kind===format) {
      return normalizeState(value).floors.map(floor=>{
        const id=state.floors.some(existing=>existing.id===floor.id)?idOf():floor.id;
        return normalizeFloor({...floor,id});
      });
    }
    if (isHtml && value?.planId) return [legacyFloor(raw,value)];
    if (value?.planId==="5f-green-scope-v1") {
      const reference=state.floors.find(floor=>floor.legacyId===value.planId);
      if (!reference) throw new Error("此 v12 JSON 缺少底图。请先选择 v12 保存的完整可编辑 HTML。");
      const oldAssets=new Map((reference.project.imageAssets??[]).map(asset=>[asset.id,asset]));
      const imageAssets=(value.imageAssets??[]).map(asset=>asset.dataUrl?asset:oldAssets.get(asset.id)??asset);
      return [normalizeFloor({...reference,id:idOf(),name:reference.name+"（导入）",
        project:{...value,imageAssets,scaleCalibrated:true}})];
    }
    throw new Error("请选择 AP Designer 工程或 v12 保存的完整可编辑 HTML。");
  }

  // Use the same editor coordinates and margins as designer.py Sheet.
  async function imageFloor(file) {
    if (file.size>32*1024*1024) throw new Error("底图超过 32 MiB，请先缩小图片。");
    const bitmap=await createImageBitmap(file).catch(()=>null);
    if (!bitmap) throw new Error("图片无法解码，请选择有效的 PNG、JPEG 或 WebP。");
    try {
      const {width:w,height:h}=bitmap, scale=Math.min(810/w,605/h);
      const width=w*scale,height=h*scale,x=18,y=16;
      if (Math.min(width,height)<25) throw new Error("图片过窄，请先裁剪出规划区域。");
      const canvas=document.createElement("canvas"), factor=Math.min(1,3000/w,3000/h);
      canvas.width=Math.round(w*factor);
      canvas.height=Math.round(h*factor);
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#fff";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      let href=canvas.toDataURL("image/png");
      if (href.length>3400000) href=canvas.toDataURL("image/jpeg",.92);
      const bounds={left:x,top:y,right:x+width,bottom:y+height};
      return normalizeFloor({id:idOf(),name:file.name.replace(/\.[^.]+$/,"").trim()||"新图纸",
        frame:{x:0,y:0,width:width+36,height:height+78},bounds,footprint:bounds,
        source:{x,y,width,height,href},metresPerPixel:null});
    } finally { bitmap.close(); }
  }

  async function offerImport(event) {
    const file=event.target.files?.[0];
    event.target.value="";
    if (!file || !state || importing || resetting) return;
    try {
      if (file.size>250*1024*1024) throw new Error("导入文件超过 250 MiB。");
      const prior=state, image=/\.(png|jpe?g|webp)$/i.test(file.name);
      if (!image && !/\.(html?|json)$/i.test(file.name))
        throw new Error("请选择 PNG、JPEG、WebP 或工程 HTML、JSON。PDF 请先用生成脚本转换。");
      const additions=image ? [await imageFloor(file)] : incomingFloors(await file.text(),file.name);
      if (resetting || state!==prior || $("reset-dialog").open || $("import-dialog").open) return;
      queuedImport=additions;
      $("import-tip").hidden=!image;
      $("import-dialog").querySelector(".dialog-body > p").textContent=state.floors.length
        ? "确认后将新增图纸标签，保留当前工程的所有楼层。"
        : "每张图纸会在独立的标签页中打开。";
      if (!queuedImport.length || state.floors.length+queuedImport.length>30)
        throw new Error("该导入没有图纸，或图纸总数将超过 30 张。");
      $("import-list").replaceChildren(...queuedImport.map(floor=>{
        const {aps,wires,photoMarkers=[],imageAssets=[]}=floor.project;
        const present=new Set(imageAssets.filter(asset=>asset.dataUrl).map(asset=>asset.id));
        const wanted=new Set(photoMarkers.flatMap(marker=>marker.assetIds??[]));
        const missing=[...wanted].filter(id=>!present.has(id)).length;
        return makeElement("li",floor.name+" · "+scaleState(floor)+" · "+aps.length+" 个 AP · "+wires.length+" 条布线 · "+photoMarkers.length+" 个照片点"+
          (missing?" · 缺少 "+missing+" 张照片":""));
      }));
      $("import-error").textContent="";
      $("import-dialog").showModal();
    } catch(error) { notice(error.message); }
  }

  async function confirmImport() {
    if (importing || !queuedImport.length) return;
    importing=true;
    $("confirm-import").disabled=$("cancel-import").disabled=true;
    $("import-error").textContent="正在校验…";
    const additions=queuedImport;
    try {
      await Promise.all(additions.map(floor=>mount(floor).promise));
      for (const floor of additions) collect(floor);
      state.floors.push(...additions);
      queuedImport=[];
      $("import-dialog").close();
      activate(additions[0].id,true);
      notice("已新增 "+additions.length+" 个图纸标签页。");
    } catch(error) {
      for (const floor of additions) unload(floor.id);
      $("import-error").textContent=error.message;
    } finally {
      importing=false;
      $("confirm-import").disabled=$("cancel-import").disabled=false;
    }
  }

  window.APDesigner={
    ready(id) {
      const record=frames.get(id);
      if (!record) return;
      clearTimeout(record.timer); record.ready=true; record.resolve();
      api(record)?.storageStatus(draftDB?"可保存到本机草稿或下载 HTML":"可保存为离线 HTML");
    },
    failed(id,message) {
      const record=frames.get(id);
      if (!record) return;
      clearTimeout(record.timer);
      record.reject(new Error(record.floor.name+" · "+message));
    },
    changed(id) {
      const floor=state?.floors.find(f=>f.id===id);
      if (!floor || !api(frames.get(id))) return;
      collect(floor); refreshTab(floor); scheduleDraft();
    },
    viewChanged(id) {
      const floor=state?.floors.find(f=>f.id===id), live=api(frames.get(id));
      if (!floor || !live) return;
      floor.view=live.view();
      scheduleDraft();
    },
    exportProject
  };

  $("add-project").addEventListener("click",()=>$("project-file").click());
  $("tab-add-project")?.addEventListener("click",()=>$("project-file").click());
  $("empty-import")?.addEventListener("click",()=>$("project-file").click());
  $("project-file").addEventListener("change",offerImport);
  $("clear-ap-wires")?.addEventListener("click",()=>openResetDialog("ap-wires"));
  $("reset-layout")?.addEventListener("click",()=>openResetDialog("layout"));
  $("confirm-reset").addEventListener("click",confirmReset);
  $("reset-dialog").addEventListener("cancel",event=>{if(resetting)event.preventDefault();});
  $("reset-dialog").addEventListener("close",()=>{if(!resetting)pendingReset="";});
  $("confirm-import").addEventListener("click",confirmImport);
  $("import-dialog").addEventListener("cancel",event=>{if(importing)event.preventDefault();});
  $("import-dialog").addEventListener("close",()=>{if(!importing)queuedImport=[];});
  $("save-html").addEventListener("click",()=>exportProject("html"));
  $("save-json").addEventListener("click",()=>exportProject("json"));
  $("import-profile").addEventListener("click",()=>$("profile-file").click());
  $("profile-file").addEventListener("change",event=>{
    const file=event.target.files?.[0];
    event.target.value="";
    if (file) api(frames.get(state?.activeFloorId))?.use(file);
  });
  for (const button of document.querySelectorAll("[data-floor-action]")) button.addEventListener("click",()=>{
    const tools=api(frames.get(state?.activeFloorId));
    if (tools) tools.action(button.dataset.floorAction);
    else notice("请先选择图纸。");
  });
  for (const menuId of ["menu","more-menu"]) {
    $(menuId)?.addEventListener("click",event=>{if(event.target.closest("button"))$(menuId).open=false;});
  }
  document.addEventListener("pointerdown",event=>{
    for (const menuId of ["menu","more-menu"]) {
      const m=$(menuId);
      if (m?.open && !m.contains(event.target)) m.open=false;
    }
  });

  async function boot() {
    try {
      const embedded=embeddedProject();
      draftKey=location.pathname+"::"+embedded.documentId;
      draftDB=await draftAccess();
      const saved=await draftRead().catch(()=>null);
      draftGeneration=saved?.draftGeneration??null;
      try { state=saved?normalizeState(saved):embedded; } catch { state=embedded; }
      if (saved && state!==embedded) {
        const embeddedById=new Map(embedded.floors.map(f=>[f.id,f]));
        for (const floor of state.floors) {
          const src=embeddedById.get(floor.id);
          const rawSaved=saved.floors?.find(f=>f.id===floor.id);
          if (src && !Array.isArray(rawSaved?.baseComponents))
            floor.baseComponents=structuredClone(src.baseComponents);
        }
      }
      activate(state.activeFloorId);
      document.body.dataset.ready="true";
    } catch (error) { notice(error.message); }
  }
  boot();
})();
