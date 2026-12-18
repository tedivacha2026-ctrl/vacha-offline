const assert=require('assert'),fs=require('fs'),vm=require('vm');
const elements={};
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.style={};this.hidden=false;this.value='';}
  appendChild(x){this.children.push(x);if(x.id)elements[x.id]=x;return x;}
  insertBefore(x){this.appendChild(x);}
  querySelector(){return new Element('actions');}
  click(){this.clicked=true;}
  set innerHTML(v){this.children=[];if(this.id==='tabletSeriesModal'){
    for(const id of ['tabletSeriesPreview','tabletSeriesCount','tabletSeriesInput','tabletSeriesTake','tabletSeriesDone']){
      const e=new Element('div');e.id=id;elements[id]=e;
    }
  }}
}
for(const id of ['cropModal','cropImage','preview'])elements[id]=new Element(id);
elements.cropImage.getBoundingClientRect=()=>({width:400,height:300});
const body=new Element('body');
let checkpoints=0,draws=0,errors=[];
const ctx={document:{body,createElement:t=>new Element(t),createTextNode:t=>({text:t}),getElementById:id=>elements[id]},
  window:{addEventListener(){}},requestAnimationFrame:f=>f(),photoGalleryDraft:[],bulkPhotos:[],photoDraft:'',
  $:id=>elements[id],cropRect:null,compress:async f=>'data:'+f.name,
  checkpointProductPhotos:async()=>{checkpoints++},drawGallery:()=>draws++,updateNativeCameraSeries(){},
  addBulkFiles:async files=>{ctx.bulkPhotos.push({data:'data:'+files[0].name})},msg:m=>errors.push(m)};
ctx.showCropRect=()=>ctx.tabletCropSync();
vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/tablet-capture-fix.js','utf8'),ctx);
const settle=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
(async()=>{
  ctx.tabletCropControls();ctx.tabletCropInit();
  assert.equal(ctx.cropRect.w,320);assert.equal(ctx.cropRect.h,240);
  elements.tabletEdge0.value=30;elements.tabletEdge0.oninput();
  assert.equal(ctx.cropRect.x,120);assert.equal(ctx.cropRect.w,240);
  ctx.cropRect={x:40,y:30,w:200,h:150};ctx.tabletCropSync();
  assert.equal(elements.tabletEdge0.value,10);assert.equal(elements.tabletEdge2.value,40);
  ctx.tabletStartSeries();
  for(let i=0;i<2;i++){
    elements.tabletSeriesTake.onclick();assert(elements.tabletSeriesInput.clicked);
    elements.tabletSeriesInput.files=[{name:'photo'+i}];elements.tabletSeriesInput.onchange();await settle();
  }
  assert.equal(ctx.photoGalleryDraft.length,2);assert.equal(checkpoints,2);assert.equal(draws,2);
  assert.equal(ctx.photoGalleryDraft[0].role,'front');
  elements.tabletSeriesDone.onclick();assert(elements.tabletSeriesModal.hidden);
  ctx.tabletStartSeries('bulk');elements.tabletSeriesInput.files=[{name:'bulk'}];elements.tabletSeriesInput.onchange();await settle();
  assert.equal(ctx.bulkPhotos.length,1);assert.equal(ctx.photoGalleryDraft.length,2);
  assert.equal(errors.length,0);
  console.log('Tablet crop controls and repeated product/bulk capture passed');
})().catch(e=>{console.error(e);process.exitCode=1});
