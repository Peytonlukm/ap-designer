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
