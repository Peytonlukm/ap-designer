const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const assets = path.join(__dirname,"../assets");
const source = name => fs.readFileSync(path.join(assets,name),"utf8");
const catalogue = JSON.parse(source("component-catalog.json"));
const bounds = {left:0,top:0,right:300,bottom:200};
const ctx = vm.createContext({catalogue,FloorLayout:{footprint:bounds,excluded:[],metresPerPixel:.05}});
vm.runInContext(source("components.js")+"\nconst ComponentModel=createComponentModel(catalogue);",ctx);
const model = vm.runInContext("ComponentModel",ctx);
const editor = source("editor.html");
const rfSource = editor.slice(editor.indexOf("const RfCore ="),editor.indexOf("\n})();",editor.indexOf("const RfCore ="))+6);
const rf = vm.runInContext(rfSource+"\nRfCore",ctx);
test("coverage scope distinguishes excluded and outside cells from signal samples", () => {
  const withExclusions=vm.runInNewContext(rfSource+"\nRfCore",{
    FloorLayout:{footprint:bounds,excluded:[[40,30,80,70]],metresPerPixel:.05}
  });
  assert.equal(withExclusions.coverageStatus({x:50,y:50}),"excluded");
  assert.equal(withExclusions.coverageStatus({x:400,y:50}),"outside");
  assert.equal(withExclusions.coverageStatus({x:100,y:50}),"sample");
  assert.equal(withExclusions.inCoverage({x:50,y:50}),false);
  assert.equal(withExclusions.inCoverage({x:100,y:50}),true);
});

function editorBlock(start, end) {
  const from=editor.indexOf(start), to=editor.indexOf(end,from+start.length);
  assert.ok(from>=0 && to>from,"editor test fixture boundaries");
  return editor.slice(from,to);
}

const radioContext=vm.createContext({FloorLayout:{footprint:bounds,excluded:[],metresPerPixel:.05},
  ApData:JSON.parse(source("ap-catalog.json")), structuredClone, URL, bandLabel:band=>band+" GHz"});
for (const sourceBlock of [
  rfSource,
  editorBlock("const InterferenceCore =", "\n})();")+"\n})();",
  editorBlock("const ChannelPlanner =", "\n})();")+"\n})();",
  editorBlock("const ApCatalog =", "\n})();")+"\n})();",
  editorBlock("  function plain(value, label)", "  function normalizeBreaks(value)"),
  editorBlock("  function riskInteger(", "  function riskName("),
  editorBlock("  const copyPowerInputs=", "  let apCopySourceId="),
]) vm.runInContext(sourceBlock,radioContext);
const copyApProperties=vm.runInContext("copyApProperties",radioContext);
const normalizeRf=vm.runInContext("normalizeRf",radioContext);

test("AP property copy keeps working power tuples and lets each target keep its channel", () => {
  const sender={id:"source",name:"AP-A",type:"CW9172I",note:"现场",x:30,y:45,rf:normalizeRf({
    presetId:"cisco-cw9172i", heightM:3.25, radios:{"5":{mode:"backoff",referenceDbm:18,backoffDb:4,
      primaryChannel:149,widthMHz:80,centerChannel:155,channelMode:"manual"}},
  })};
  const targets=[36,44].map((channel,i)=>({id:"target"+i,name:"AP-"+i,type:"",note:"原备注",
    x:50+i,y:70,rf:normalizeRf({radios:{"5":{enabled:true,eirpDbm:17,gainDbi:3,channelMode:"manual",
      primaryChannel:channel,widthMHz:20}}})}));
  const original=JSON.stringify(targets);
  const selected=new Set(["radio"]);
  const applied=targets.map(target=>copyApProperties(sender,target,selected));
  for (const [index,target] of applied.entries()) {
    assert.equal(target.rf.radios["5"].mode,"backoff");
    assert.equal(target.rf.radios["5"].referenceDbm,18);
    assert.equal(target.rf.radios["5"].backoffDb,4);
    assert.equal(target.rf.radios["5"].primaryChannel,targets[index].rf.radios["5"].primaryChannel);
    assert.equal(target.rf.radios["5"].widthMHz,20);
    assert.equal(target.rf.radios["5"].channelMode,"manual");
    assert.equal(target.name,targets[index].name);
    assert.equal(target.id,targets[index].id);
    assert.equal(target.x,targets[index].x);
    assert.equal(target.note,targets[index].note);
  }
  const complete=copyApProperties(sender,targets[0],new Set(["model","height","radio","channel","note"]));
  assert.equal(complete.type,"CW9172I");
  assert.equal(complete.rf.presetId,"cisco-cw9172i");
  assert.equal(complete.rf.heightM,3.25);
  assert.equal(complete.note,"现场");
  assert.equal(complete.rf.radios["5"].gainDbi,5);
  assert.equal(complete.rf.radios["5"].primaryChannel,149);
  assert.equal(complete.rf.radios["5"].widthMHz,80);
  assert.equal(complete.rf.radios["5"].centerChannel,155);
  assert.equal(JSON.stringify(targets),original);
});

test("AP copy rejects incompatible bands and incomplete manual settings", () => {
  const target={rf:normalizeRf({presetId:"meraki-mr46"})};
  const source={rf:normalizeRf({presetId:"cisco-cw9172i",radios:{
    "5":{channelMode:"manual",primaryChannel:36}, "6":{enabled:true,eirpDbm:18},
  }})};
  const original=JSON.stringify(target);
  assert.throws(()=>copyApProperties(source,target,new Set(["radio"])),/不支持 6 GHz/);
  assert.throws(()=>copyApProperties(source,target,new Set(["channel"])),/手工信道不完整/);
  assert.equal(JSON.stringify(target),original);
});

test("the apply action commits all AP updates together and history restores them together", () => {
  const source={id:"a",note:"new",rf:normalizeRf({})};
  const targets=["b","c"].map(id=>({id,note:"old",rf:normalizeRf({})}));
  const initial={aps:[source,...targets],wires:[{id:"wire",points:[{apId:"b"},{apId:"c"}]}]};
  const updates=new Map(targets.map(target=>[target.id,copyApProperties(source,target,new Set(["note"]))]));
  const past=[], future=[];
  const context=vm.createContext({project:initial,structuredClone,past,future,pointer:null,selected:null,vertex:-1,
    refreshApCopy:()=>updates, commit:before=>past.push(before), current:()=>null,
    $:()=>({close(){}}), saveLocal(){}, render(){}, notice(){}});
  vm.runInContext(editorBlock("  function applyApCopy(event)", "  function previewProfiles(data)"),context);
  vm.runInContext(editorBlock("  function history(from, to)", "  function setTab(name)"),context);
  vm.runInContext("applyApCopy({preventDefault(){}})",context);
  assert.equal(past.length,1);
  assert.deepEqual(context.project.aps.map(ap=>ap.note),["new","new","new"]);
  assert.deepEqual(context.project.wires,initial.wires);
  vm.runInContext("history(past,future)",context);
  assert.equal(context.project,initial);
  assert.equal(future.length,1);
});

test("power input modes agree and never substitute manufacturer maximum", () => {
  const radio = {...rf.defaultRadio("5"), enabled:true, maxTxDbm:25, gainDbi:6, feederLossDb:1};
  assert.equal(rf.eirp(radio), null);
  for (const values of [
    {mode:"eirp",eirpDbm:20}, {mode:"eirpMw",eirpMw:100},
    {mode:"conducted",txDbm:15}, {mode:"conductedMw",txMw:10**1.5},
    {mode:"backoff",referenceDbm:19,backoffDb:4}
  ]) {
    assert.equal(rf.eirp({...radio,...values}),20);
    assert.equal(rf.eirp({...radio,...values,enabled:false}),null);
  }
  assert.equal(rf.eirp({...radio,mode:"conductedMw",txMw:0}),null);
  assert.equal(rf.eirp({...radio,mode:"backoff",backoffDb:3}),null);
});

test("directional loss rotates in plan and elevation and applies once", () => {
  const settings = {...rf.defaultSettings(),metresPerPixel:.05,receiverHeightM:2};
  const radio = {...rf.defaultRadio("5"),enabled:true,eirpDbm:20};
  const ap = {x:100,y:100,id:"a",rf:{heightM:2,radios:{"5":radio}}};
  const evaluate = (x,y) => {
    const world = rf.model(settings,[],[ap]);
    return rf.strongest({x,y},world,true);
  };
  const baseline = evaluate(200,100);
  assert.equal(baseline.antennaLoss,0);
  Object.assign(radio,{pattern:"directional",azimuthDeg:90,maxAttenuationDb:22});
  assert.equal(evaluate(200,100).dbm,baseline.dbm);
  assert.ok(Math.abs(evaluate(150,50).antennaLoss-3)<1e-8);
  assert.equal(evaluate(0,100).dbm,baseline.dbm-22);
  ap.rf.heightM=7;
  radio.downtiltDeg=45;
  assert.ok(evaluate(200,100).antennaLoss<1e-8);
  radio.downtiltDeg=90;
  assert.ok(evaluate(100,100).antennaLoss<1e-8);
});
const wall = {id:"wall",type:"wall.concrete",a:{x:10,y:100},b:{x:290,y:100}};
const door = {id:"door",type:"door.single",wallId:"wall",offset:60,width:30,state:"closed",material:"woodDoor"};
const window = {id:"window",type:"window.glazing",wallId:"wall",offset:190,width:40,material:"glass"};
const pillar = {id:"pillar",type:"column.rect",x:150,y:50,width:30,depth:20,material:"concrete"};

function through(rows,a,b) {
  const plan=model.plan(model.normalize(rows,bounds));
  const world=rf.model(rf.defaultSettings(),plan.obstacles,[]);
  const result=rf.link({...a,power:20,baseLoss:0,height:2},b,world,true);
  return [result.wallLoss,...result.walls.map(item=>item.id)];
}

test("wall, door and glazing account for each crossing once",()=>{
  const at = (x,rows) => through(rows,{x,y:90},{x,y:112});
  assert.deepEqual(at(30,[wall,door,window]),[20,"wall:1"]);
  assert.deepEqual(at(70,[wall,door,window]),[6,"door"]);
  assert.deepEqual(at(70,[wall,{...door,state:"open"},window]),[0]);
  assert.deepEqual(at(200,[wall,door,window]),[7,"window"]);
  assert.deepEqual(at(185,[wall,door,{...window,width:10}]),[20,"wall:2"]);
  assert.deepEqual(at(70,[wall,{...door,state:"unknown"},window]),[8,"door"]);
});

test("columns use their rotated section and ignore a ray merely touching the edge",()=>{
  assert.deepEqual(through([pillar],{x:90,y:50},{x:210,y:50}),[20,"pillar"]);
  assert.deepEqual(through([pillar],{x:90,y:40},{x:210,y:40}),[0]);
  assert.deepEqual(through([pillar],{x:90,y:38},{x:210,y:38}),[0]);
  assert.deepEqual(through([{...pillar,angle:45}],{x:90,y:38},{x:210,y:38}),[20,"pillar"]);
  assert.deepEqual(through([{...pillar,y:65}],{x:90,y:50},{x:210,y:50}),[0]);
});

test("rounded columns and reference facilities use their own footprint rules",()=>{
  const round={...pillar,type:"column.round"};
  const stair={id:"stair",type:"facility.stair",x:50,y:59,width:40,depth:36,sourceDetail:true};
  assert.deepEqual(through([round,stair],{x:27,y:50},{x:210,y:50}),[20,"pillar"]);
  assert.deepEqual(through([round,stair],{x:27,y:40},{x:210,y:40}),[0]);
  assert.deepEqual(through([{...round,angle:90}],{x:110,y:37},{x:190,y:37}),[20,"pillar"]);
  const result=model.normalize([{...round,x:13,y:24,angle:45},stair],bounds);
  assert.equal(result[1].sourceDetail,true);
  assert.throws(()=>model.normalize([{...round,x:12,y:24,angle:45}],bounds),/超出图纸边界/);
});

test("sliding doors, roller doors and interior glazing replace the host interval",()=>{
  const at = (x,rows) => through(rows,{x,y:90},{x,y:112});
  assert.deepEqual(at(70,[wall,{...door,type:"door.sliding"}]),[6,"door"]);
  assert.deepEqual(at(70,[wall,{...door,type:"door.roller",state:"open"}]),[0]);
  assert.deepEqual(at(200,[wall,{...window,type:"window.internal"}]),[7,"window"]);
});

test("invalid opening transactions and unknown types are rejected",()=>{
  assert.throws(()=>model.normalize([door],bounds),/宿主墙/);
  assert.throws(()=>model.normalize([wall,{...door,width:160}],bounds),/超出宿主墙/);
  assert.throws(()=>model.normalize([wall,door,{...window,offset:65}],bounds),/重叠/);
  assert.throws(()=>model.normalize([wall,{...window,id:wall.id}],bounds),/重复/);
  assert.throws(()=>model.normalize([{...wall,type:"constructor"}],bounds),/无法识别/);
});

test("extended CAD component types normalize with defaultMaterial, seats, and RF rules",()=>{
  const curtain={id:"cw",type:"wall.curtain",a:{x:10,y:100},b:{x:290,y:100}};
  const rev={id:"rev",type:"door.revolving",wallId:"cw",offset:140,width:40,state:"closed",material:"woodDoor"};
  const steel={id:"st",type:"column.steel",x:150,y:50,width:24,depth:24};
  const esc={id:"esc",type:"facility.escalator",x:50,y:50,width:30,depth:50};
  const atrium={id:"void",type:"facility.void",x:250,y:50,width:40,depth:40};
  const cluster={id:"cl",type:"desk.cluster",x:80,y:150,width:80,depth:40};
  const table={id:"tb",type:"furniture.table",x:180,y:150,width:50,depth:50,seats:6};
  const bed={id:"bd",type:"furniture.bed",x:250,y:150,width:40,depth:50};

  const items=model.normalize([curtain,rev,steel,esc,atrium,cluster,table,bed],bounds);
  const byId=Object.fromEntries(items.map(x=>[x.id,x]));
  assert.equal(byId.cw.material,"glass");
  assert.equal(byId.st.material,"metal");
  assert.equal(byId.cl.seats,4);
  assert.equal(byId.tb.seats,6);
  assert.equal("material" in byId.esc,false);
  assert.equal("material" in byId.void,false);
  assert.equal("material" in byId.bd,false);

  // Curtain wall attenuates as glass (7 dB at 5 GHz); revolving door replaces host interval
  assert.deepEqual(through([curtain,rev],{x:40,y:90},{x:40,y:112}),[7,"cw:1"]);
  assert.deepEqual(through([curtain,rev],{x:150,y:90},{x:150,y:112}),[6,"rev"]);
  assert.deepEqual(through([curtain,{...rev,state:"open"}],{x:150,y:90},{x:150,y:112}),[0]);
  // Steel column uses metal (falls back to 8 dB unknown unless overridden) and counts once
  assert.deepEqual(through([steel,esc,atrium,bed],{x:100,y:50},{x:200,y:50}),[8,"st"]);
  assert.deepEqual(through([{...steel,lossDb:{"5":14}}],{x:100,y:50},{x:200,y:50}),[14,"st"]);

  // Generic seat bounds enforcement
  assert.throws(()=>model.normalize([{...cluster,seats:1}],bounds),/2 至 12/);
  assert.throws(()=>model.normalize([{...cluster,seats:13}],bounds),/2 至 12/);
  assert.throws(()=>model.normalize([{...table,seats:13}],bounds),/2 至 12/);
  assert.throws(()=>model.normalize([{id:"m",type:"furniture.meeting",x:150,y:150,width:60,depth:40,seats:31}],bounds),/2 至 30/);
});
