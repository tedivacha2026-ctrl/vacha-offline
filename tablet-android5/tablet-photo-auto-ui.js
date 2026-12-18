(function(){
  'use strict';
  var timer=0,running=false,again=false;
  var panel=document.getElementById('photoRoleAutoPanel'),toggle=document.getElementById('photoRoleAutoGemini'),status=document.getElementById('photoRoleAutoStatus');
  if(!panel||!toggle||!status)return;
  try{toggle.checked=localStorage.getItem('vachaPhotoRoleGemini')!=='off';}catch(e){toggle.checked=true;}
  toggle.onchange=function(){try{localStorage.setItem('vachaPhotoRoleGemini',toggle.checked?'on':'off');}catch(e){}};
  function image(data){return new Promise(function(resolve,reject){var im=new Image();im.onload=function(){resolve(im)};im.onerror=reject;im.src=data;});}
  async function hasBarcode(data){
    try{
      if(window.ZXing&&window.ZXing.BrowserMultiFormatReader){
        var im=await image(data),reader=new window.ZXing.BrowserMultiFormatReader();
        try{var result=await reader.decodeFromImageElement(im);if(result&&result.getText())return true;}catch(e){}
        for(var turn=1;turn<=1;turn++){
          try{var c=document.createElement('canvas'),w=im.naturalWidth,h=im.naturalHeight;c.width=h;c.height=w;
          var ctx=c.getContext('2d');ctx.translate(h,0);ctx.rotate(Math.PI/2);ctx.drawImage(im,0,0);
          var rotated=await image(c.toDataURL('image/jpeg',.9));
          var found=await reader.decodeFromImageElement(rotated);if(found&&found.getText())return true;}catch(e){}
        }
      }
      if(window.vachaBarcodesFromPhoto)return (await window.vachaBarcodesFromPhoto(data)).length>0;
    }catch(e){}
    return false;
  }
  function queue(){clearTimeout(timer);timer=setTimeout(function(){void run();},1000);}
  async function run(){
    if(running){again=true;return;}
    var list=photoGalleryDraft.filter(function(p){return p.autoRolePending&&!p.roleManual&&p.data;});
    if(!list.length)return;
    running=true;status.textContent='Fotos werden zugeordnet …';
    var codes=[],dates=[],ai=[];
    try{
      for(var i=0;i<list.length;i++){
        codes[i]=await hasBarcode(list[i].data);dates[i]=[];
        if(!codes[i]&&typeof window.vachaReadMhdPhoto==='function'){
          try{var result=await window.vachaReadMhdPhoto(list[i].data);dates[i]=result.dates||[];}catch(e){}
        }
      }
      if(toggle.checked&&navigator.onLine&&typeof api==='function'&&typeof employeeSignedIn==='function'&&employeeSignedIn()&&list.some(function(p,i){return !codes[i]&&!dates[i].length;})){
        status.textContent='Gemini prüft die Fotos …';
        try{
          var result=await api('analyse',{photos:list.map(function(p){return p.data;}),mode:'product'});
          if(result&&result.groupMismatch)status.textContent='Möglicherweise verschiedene Artikel. Bitte Zuordnung prüfen.';
          else {
            if(result&&Array.isArray(result.roles))ai=result.roles;
            // Older server versions may omit the per-photo roles.
            if(!ai.length){
              for(var j=0;j<list.length;j++){
                if(codes[j]||dates[j].length||list[j].roleManual)continue;
                try{
                  var one=await api('analyse',{photos:[list[j].data],mode:'product'});
                  if(one.barcode||one.secondaryBarcode)ai[j]='code';
                  else if(one.mhd){try{date(String(one.mhd));ai[j]='date';}catch(e){}}
                  else if(one.name)ai[j]='front';
                }catch(e){}
              }
            }
          }
        }catch(e){status.textContent='Gemini nicht erreichbar. Lokale Vorschläge bleiben erhalten.';}
      }
      var assigned=0,unresolved=0;
      list.forEach(function(p,i){
        if(!photoGalleryDraft.includes(p)||p.roleManual)return;
        var role=window.VachaPhotoRoles.proposedRole(p,ai[i],codes[i],dates[i]);
        p.role=role;p.autoRolePending=false;
        if(role==='all'||role==='auto')unresolved++;else assigned++;
      });
      var front=photoGalleryDraft.find(function(p){return p.role==='front';});
      if(front){photoDraft=front.data;document.getElementById('preview').src=front.data;document.getElementById('preview').hidden=false;}
      else if(photoGalleryDraft.some(function(p){return p.data===photoDraft&&['code','date'].includes(p.role);})){
        photoDraft='';document.getElementById('preview').hidden=true;
      }
      if(window.vachaDrawGallery)window.vachaDrawGallery();
      await checkpointProductPhotos();
      status.textContent=assigned+' Foto(s) vorgeschlagen'+(unresolved?' · '+unresolved+' bitte manuell zuordnen.':'. Bitte kurz prüfen.');
    }catch(e){status.textContent='Zuordnung nicht abgeschlossen. Bitte Fotos manuell zuordnen.';}
    finally{running=false;if(again){again=false;queue();}}
  }
  window.vachaQueuePhotoRoles=queue;
})();
