const assert=require('assert');
const fs=require('fs');
const vm=require('vm');
const context={};
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/tablet-photo-edit.js','utf8'),context);
function jpeg(orientation,little){
  const b=new ArrayBuffer(40),v=new DataView(b);
  v.setUint16(0,0xffd8);v.setUint16(2,0xffe1);v.setUint16(4,34);
  v.setUint32(6,0x45786966);v.setUint16(10,0);
  v.setUint16(12,little?0x4949:0x4d4d);v.setUint16(14,42,little);
  v.setUint32(16,8,little);v.setUint16(20,1,little);
  v.setUint16(22,0x112,little);v.setUint16(24,3,little);
  v.setUint32(26,1,little);v.setUint16(30,orientation,little);
  return b;
}
for(const little of [true,false])for(let o=1;o<=8;o++){
  const b=jpeg(o,little),result=context.tabletExifOrientation(b);
  assert.equal(result.orientation,o);
  assert.equal(new DataView(b).getUint16(30,little),1);
}
assert.equal(context.tabletExifOrientation(new ArrayBuffer(0)).orientation,1);
const handlers={},docHandlers={};
let box=null;
Object.assign(context,{
  $:id=>id==='cropStage'?{addEventListener:(n,f)=>handlers[n]=f}:{hidden:false},
  document:{addEventListener:(n,f)=>docHandlers[n]=f},
  cropStart:null,cropRect:null,cropPoint:e=>({x:e.clientX,y:e.clientY}),
  showCropRect:()=>{box=context.cropRect;}
});
context.tabletInstallCrop();
let prevented=0;
const touch=(x,y)=>({clientX:x,clientY:y});
handlers.touchstart({touches:[touch(10,20)],preventDefault:()=>prevented++});
handlers.touchmove({touches:[touch(70,90)],preventDefault:()=>prevented++});
handlers.touchend({changedTouches:[touch(70,90)],preventDefault:()=>prevented++});
assert.equal(box.x,10);assert.equal(box.y,20);assert.equal(box.w,60);assert.equal(box.h,70);
assert.equal(prevented,3);
console.log('EXIF orientations and touch crop passed');
