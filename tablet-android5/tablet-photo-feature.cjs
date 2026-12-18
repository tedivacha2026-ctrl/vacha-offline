const fs=require('fs');
const path=require('path');
module.exports=function(html){
  function replace(from,to,count=1){
    const n=html.split(from).length-1;
    if(n!==count)throw Error('Foto-Funktion: unerwartete Fundstellen '+n+' für '+from.slice(0,60));
    html=html.split(from).join(to);
  }
  replace("photoGalleryDraft.length===0?'front':photoGalleryDraft.length===1?'code':photoGalleryDraft.length===2?'date':'all'","'all'",2);
  replace("photoGalleryDraft.push({name:'Kamerafoto '+(photoGalleryDraft.length+1),role,data})",
    "photoGalleryDraft.push({name:'Kamerafoto '+(photoGalleryDraft.length+1),role,data,autoRolePending:true})");
  replace("photoGalleryDraft.push({name:f.name||('Foto '+(photoGalleryDraft.length+1)),role,data})",
    "photoGalleryDraft.push({name:f.name||('Foto '+(photoGalleryDraft.length+1)),role,data,autoRolePending:true})");
  replace("return new File([bytes],'TeamVacha_'+(index+1)+'.jpg',{type:'image/jpeg'});",
    "var blob=new Blob([bytes],{type:'image/jpeg'});try{blob.name='TeamVacha_'+(index+1)+'.jpg';}catch(e){}return blob;");
  replace('function drawGallery(){',"function drawGallery(){window.vachaDrawGallery=drawGallery;");
  replace('sel.onchange=()=>{p.role=sel.value;','sel.onchange=()=>{p.role=sel.value;p.roleManual=true;p.autoRolePending=false;');
  replace('drawGallery();const seen=[];','drawGallery();if(window.vachaQueuePhotoRoles)window.vachaQueuePhotoRoles();const seen=[];');
  replace('drawGallery();updateCameraSeriesCount();','drawGallery();if(window.vachaQueuePhotoRoles)window.vachaQueuePhotoRoles();updateCameraSeriesCount();');
  replace('<div id="photoGallery"></div>',
    '<div id="photoRoleAutoPanel"><label><input id="photoRoleAutoGemini" type="checkbox" checked> Fotos automatisch mit Gemini zuordnen</label><small>Bei Online-Erkennung werden neue Fotos an Gemini gesendet. Falls nötig, wird jedes Foto einzeln geprüft (bis zu 6 Anfragen). Du kannst jede Zuordnung ändern.</small><small id="photoRoleAutoStatus" role="status"></small></div><div id="photoGallery"></div>');
  const roles=fs.readFileSync(path.join(__dirname,'tablet-photo-roles.js'),'utf8');
  const ui=fs.readFileSync(path.join(__dirname,'tablet-photo-auto-ui.js'),'utf8');
  html=html.replace('</body>','<script>'+roles+'\n'+ui+'</script></body>');
  return html;
};
