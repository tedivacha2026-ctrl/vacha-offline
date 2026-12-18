// Read and neutralize JPEG EXIF orientation before decoding. Older WebViews
// disagree on whether image decoding applies it automatically.
function tabletExifOrientation(buffer) {
  var v=new DataView(buffer),size=v.byteLength;
  if(size<4||v.getUint16(0)!==0xffd8)return {orientation:1};
  var p=2;
  while(p+4<=size){
    if(v.getUint8(p++)!==0xff)break;
    var marker=v.getUint8(p++);
    if(marker===0xda||marker===0xd9)break;
    if(marker===0xff){p--;continue;}
    if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
    var len=v.getUint16(p),end=p+len;
    if(len<2||end>size)break;
    if(marker===0xe1&&len>=16&&v.getUint32(p+2)===0x45786966&&v.getUint16(p+6)===0){
      var t=p+8,order=v.getUint16(t),little=order===0x4949;
      if((little||order===0x4d4d)&&v.getUint16(t+2,little)===42){
        var dir=t+v.getUint32(t+4,little);
        if(dir>=t&&dir+2<=end){
          var count=v.getUint16(dir,little);
          for(var i=0;i<count;i++){
            var entry=dir+2+i*12;
            if(entry+12>end)break;
            if(v.getUint16(entry,little)===0x0112&&v.getUint16(entry+2,little)===3&&v.getUint32(entry+4,little)===1){
              var orientation=v.getUint16(entry+8,little);
              if(orientation>=1&&orientation<=8){
                v.setUint16(entry+8,1,little);
                return {orientation:orientation,patched:true};
              }
            }
          }
        }
      }
    }
    p=end;
  }
  return {orientation:1};
}
function tabletDecodePhoto(file){
  return new Promise(function(resolve,reject){
    var reader=new FileReader(),limit=Math.min(file.size,262144);
    reader.onerror=function(){reject(Error('Foto konnte nicht gelesen werden.'));};
    reader.onload=function(){
      var head=reader.result,info;
      try{info=tabletExifOrientation(head);}catch(e){info={orientation:1};}
      var blob=info.patched?new Blob([head,file.slice(limit)],{type:file.type||'image/jpeg'}):file;
      var url=URL.createObjectURL(blob),im=new Image();
      im.onerror=function(){URL.revokeObjectURL(url);reject(Error('Foto konnte nicht geöffnet werden.'));};
      im.onload=function(){
        try{
          var w=im.naturalWidth||im.width,h=im.naturalHeight||im.height,o=info.orientation;
          if(!w||!h)throw Error('Foto hat keine gültige Größe.');
          var scale=Math.min(1,2800/Math.max(w,h)),swap=o>=5;
          var c=document.createElement('canvas');
          c.width=Math.max(1,Math.round((swap?h:w)*scale));
          c.height=Math.max(1,Math.round((swap?w:h)*scale));
          var x=c.getContext('2d');x.scale(scale,scale);
          if(o===2){x.translate(w,0);x.scale(-1,1);}
          else if(o===3){x.translate(w,h);x.rotate(Math.PI);}
          else if(o===4){x.translate(0,h);x.scale(1,-1);}
          else if(o===5)x.transform(0,1,1,0,0,0);
          else if(o===6){x.translate(h,0);x.rotate(Math.PI/2);}
          else if(o===7)x.transform(0,-1,-1,0,h,w);
          else if(o===8){x.translate(0,w);x.rotate(-Math.PI/2);}
          x.drawImage(im,0,0,w,h);
          c.close=function(){c.width=0;c.height=0;};
          resolve(c);
        }catch(e){reject(e);}finally{URL.revokeObjectURL(url);}
      };
      im.src=url;
    };
    reader.readAsArrayBuffer(file.slice(0,limit));
  });
}
function tabletImageReady(im){
  return new Promise(function(resolve,reject){
    if(im.complete&&im.naturalWidth){resolve();return;}
    function clean(){im.removeEventListener('load',ok);im.removeEventListener('error',bad);}
    function ok(){clean();resolve();}
    function bad(){clean();reject(Error('Foto konnte nicht geöffnet werden.'));}
    im.addEventListener('load',ok);im.addEventListener('error',bad);
  });
}
function tabletInstallCrop(){
  var stage=$('cropStage'),mouse=false;
  function start(e){
    if($('cropModal').hidden)return;
    var p=cropPoint(e);cropStart={x:p.x,y:p.y};cropRect={x:p.x,y:p.y,w:0,h:0};showCropRect();
  }
  function move(e){
    if(!cropStart)return;
    var p=cropPoint(e);
    cropRect={x:Math.min(cropStart.x,p.x),y:Math.min(cropStart.y,p.y),
      w:Math.abs(cropStart.x-p.x),h:Math.abs(cropStart.y-p.y)};showCropRect();
  }
  function end(e){
    if(cropStart&&e)move(e);
    if(cropRect&&(cropRect.w<12||cropRect.h<12))cropRect=null;
    cropStart=null;showCropRect();
  }
  stage.addEventListener('touchstart',function(e){if(!e.touches.length)return;e.preventDefault();start(e.touches[0]);},false);
  stage.addEventListener('touchmove',function(e){if(!cropStart||!e.touches.length)return;e.preventDefault();move(e.touches[0]);},false);
  stage.addEventListener('touchend',function(e){if(!cropStart)return;e.preventDefault();end(e.changedTouches[0]);},false);
  stage.addEventListener('touchcancel',function(){end(null);},false);
  stage.addEventListener('mousedown',function(e){if(e.button!==0)return;e.preventDefault();mouse=true;start(e);},false);
  document.addEventListener('mousemove',function(e){if(mouse)move(e);},false);
  document.addEventListener('mouseup',function(e){if(mouse){mouse=false;end(e);}},false);
}
