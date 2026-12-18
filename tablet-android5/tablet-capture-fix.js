// Legacy WebView controls: explicit positioning and native file capture.
var tabletCropEdges=[10,10,10,10];
function tabletCropFromEdges(){
  var r=$('cropImage').getBoundingClientRect();
  if(!r.width||!r.height)return;
  var e=tabletCropEdges;
  cropRect={x:r.width*e[0]/100,y:r.height*e[1]/100,
    w:r.width*(100-e[0]-e[2])/100,h:r.height*(100-e[1]-e[3])/100};
  showCropRect();
}
function tabletCropSync(){
  var r=$('cropImage').getBoundingClientRect();
  if(!cropRect||!r.width||!r.height)return;
  tabletCropEdges=[cropRect.x/r.width*100,cropRect.y/r.height*100,
    (r.width-cropRect.x-cropRect.w)/r.width*100,(r.height-cropRect.y-cropRect.h)/r.height*100];
  for(var i=0;i<4;i++){var el=document.getElementById('tabletEdge'+i);if(el)el.value=Math.round(tabletCropEdges[i]);}
}
function tabletCropInit(){
  tabletCropEdges=[10,10,10,10];
  for(var i=0;i<4;i++){var el=document.getElementById('tabletEdge'+i);if(el)el.value=10;}
  tabletCropFromEdges();
}
function tabletCropControls(){
  var modal=$('cropModal'),panel=document.createElement('div');
  panel.className='tablet-crop-controls';
  var names=['Links','Oben','Rechts','Unten'];
  for(var i=0;i<4;i++)(function(n){
    var label=document.createElement('label'),input=document.createElement('input');
    label.appendChild(document.createTextNode(names[n]));input.type='range';input.min=0;input.max=45;input.value=10;input.id='tabletEdge'+n;
    input.oninput=input.onchange=function(){tabletCropEdges[n]=Number(input.value);tabletCropFromEdges();};
    label.appendChild(input);panel.appendChild(label);
  })(i);
  modal.insertBefore(panel,modal.querySelector('.crop-actions'));
  window.addEventListener('resize',function(){if(!modal.hidden)requestAnimationFrame(tabletCropFromEdges);});
}
var tabletSeriesBusy=false,tabletSeriesTarget='product';
function tabletSeriesList(){return tabletSeriesTarget==='bulk'?bulkPhotos:photoGalleryDraft;}
function tabletSeriesLimit(){return tabletSeriesTarget==='bulk'?25:5;}
function tabletStartSeries(target){
  tabletSeriesTarget=target==='bulk'?'bulk':'product';
  if(tabletSeriesList().length>=tabletSeriesLimit())throw Error('Die maximale Fotoanzahl ist erreicht.');
  var modal=document.getElementById('tabletSeriesModal');
  if(!modal){
    modal=document.createElement('div');modal.id='tabletSeriesModal';modal.className='tablet-series-modal';modal.hidden=true;
    modal.innerHTML='<b>Mehrere Fotos aufnehmen</b><p>Foto aufnehmen und bestätigen. Danach kannst du das nächste Foto aufnehmen.</p><div id="tabletSeriesPreview"></div><p id="tabletSeriesCount"></p><input id="tabletSeriesInput" type="file" accept="image/*" capture="environment" hidden><button type="button" id="tabletSeriesTake">📷 Nächstes Foto aufnehmen</button><button type="button" id="tabletSeriesDone">Fertig</button>';
    document.body.appendChild(modal);
    var input=$('tabletSeriesInput'),take=$('tabletSeriesTake');
    take.onclick=function(){if(!tabletSeriesBusy&&tabletSeriesList().length<tabletSeriesLimit()){input.value='';input.click();}};
    $('tabletSeriesDone').onclick=function(){if(!tabletSeriesBusy)modal.hidden=true;};
    input.onchange=function(){
      var file=input.files&&input.files[0];if(!file||tabletSeriesBusy)return;
      tabletSeriesBusy=true;take.disabled=true;$('tabletSeriesDone').disabled=true;
      $('tabletSeriesCount').textContent='Foto wird übernommen …';
      Promise.resolve().then(function(){
        if(tabletSeriesTarget==='bulk')return addBulkFiles([file]);
        return compress(file).then(function(data){
        if(photoGalleryDraft.length>=5)throw Error('Maximal 5 Fotos pro Artikel.');
        var role=photoGalleryDraft.length===0?'front':photoGalleryDraft.length===1?'code':photoGalleryDraft.length===2?'date':'all';
        photoGalleryDraft.push({name:'Kamerafoto '+photoGalleryDraft.length,data:data,role:role});
        if(!photoDraft){photoDraft=data;$('preview').src=data;$('preview').hidden=false;}
        drawGallery();updateNativeCameraSeries();
        return checkpointProductPhotos();
        });
      }).then(function(){},function(e){msg('Foto konnte nicht vollständig gespeichert werden: '+(e.message||e),true);})
      .then(function(){tabletSeriesBusy=false;input.value='';$('tabletSeriesDone').disabled=false;tabletSeriesRefresh();});
    };
  }
  modal.hidden=false;tabletSeriesRefresh();
}
function tabletSeriesRefresh(){
  var list=tabletSeriesList(),limit=tabletSeriesLimit(),count=list.length,host=$('tabletSeriesPreview');host.innerHTML='';
  if(count){var im=document.createElement('img');im.src=list[count-1].data;im.alt='Letztes Foto';host.appendChild(im);}
  $('tabletSeriesCount').textContent=count+' von '+limit+' Fotos übernommen.';
  $('tabletSeriesTake').disabled=count>=limit||tabletSeriesBusy;
}
