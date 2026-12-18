(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.VachaPhotoRoles=factory();
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function roleOf(value){
    var v=String(value||'').trim().toLowerCase();
    if(['front','product','productphoto','produktfotо','produktfoto'].indexOf(v)>=0)return 'front';
    if(['code','barcode','ean','upc'].indexOf(v)>=0)return 'code';
    if(['date','mhd','datum','datumsstempel'].indexOf(v)>=0)return 'date';
    if(['content','inhalt','grundpreis'].indexOf(v)>=0)return 'content';
    return '';
  }
  function proposedRole(photo,aiRole,barcodeFound,localDates){
    if(photo.roleManual)return photo.role||'all';
    if(barcodeFound)return 'code';
    if(localDates&&localDates.length)return 'date';
    return roleOf(aiRole)||photo.role||'all';
  }
  return {roleOf:roleOf,proposedRole:proposedRole};
});
