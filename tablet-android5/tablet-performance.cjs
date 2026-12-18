module.exports = function optimizeTablet(html) {
  function replaceOnce(before, after) {
    if (!html.includes(before)) throw Error('Tablet-Optimierung: Quellstelle fehlt: '+before.slice(0,90));
    html=html.replace(before,after);
  }
  // State consists of JSON data. Reuse immutable image strings instead of
  // serializing every photo to JSON on each local edit.
  replaceOnce('const clone=x=>JSON.parse(JSON.stringify(x));',
    'function clone(x){if(x===null||typeof x!=="object")return x;if(Array.isArray(x))return x.map(clone);const out={};for(const k of Object.keys(x))if(x[k]!==undefined)out[k]=clone(x[k]);return out;}');
  replaceOnce('await persist(n);render();if(hasBackgroundSyncWork(n))',
    'await persist(n);if(!syncing)render();if(hasBackgroundSyncWork(n))');
  replaceOnce('syncing=true;render();try{',
    "syncing=true;if(S.queue.length)render();else $('sync').disabled=true;try{");
  replaceOnce('finally{syncing=false;render()}',
    "finally{syncing=false;$('sync').disabled=false;render()}");
  // Show a downloaded image immediately; saving its local cache can finish
  // separately without holding up the preview.
  const photoStart=html.indexOf('function loadArticleThumb(');
  const photoEnd=html.indexOf('async function quickAddArticlePhoto(',photoStart);
  if(photoStart<0||photoEnd<0)throw Error('Foto-Cache-Stelle fehlt');
  let photoCode=html.slice(photoStart,photoEnd);
  if(!photoCode.includes('await update(n=>{')||!photoCode.includes('});if(!data)'))throw Error('Foto-Cache-Format geändert');
  photoCode=photoCode.replace('await update(n=>{','void update(n=>{')
    .replace('});if(!data)','}).catch(e=>console.warn("Foto-Cache konnte nicht gespeichert werden",e));if(!data)')
    .replace('catch(e){articlePhotoFailures.add(a.id);return null}','catch(e){return null}');
  html=html.slice(0,photoStart)+photoCode+html.slice(photoEnd);
  // Load previews only for visible rows.
  replaceOnce("if(cached?.data){im.src=cached.data;thumb.append(im)}\n  else{thumb.textContent='📦';if(a.photoKey)loadArticleThumb(a,im).then(()=>{if(S.photos[a.id]?.data){thumb.textContent='';thumb.append(im);im.src=S.photos[a.id].data}})}",
    "if(cached?.data||cached?.gallery?.length||a.photoKey){tabletBindPhoto(thumb,a)}else{thumb.textContent='📦'}");
  const start="else{thumb.textContent='📦';if(a.photoKey)loadArticleThumb(a,im).then(data=>";
  const pos=html.indexOf(start), end=html.indexOf("const info=el('div',null,'resultinfo');",pos);
  if(pos<0||end<0||end-pos>1500)throw Error('MHD-Fotostelle fehlt');
  html=html.slice(0,pos)+"else{thumb.textContent='📦';if(a.photoKey)tabletBindPhoto(thumb,a)}"+html.slice(end);
  // An unchanged server snapshot need not rewrite the entire local photo store.
  const marker="if(!Array.isArray(snap.articles)||!Array.isArray(snap.rows))throw Error('Ungültige Serverdaten');";
  replaceOnce(marker,marker+
    "if(!S.queue.length&&!S.config.aiStockEnabled&&!Object.keys(S.idCorrections||{}).length&&!(S.articleMergeHistory||[]).length&&JSON.stringify(S.articles)===JSON.stringify(snap.articles)&&JSON.stringify(S.rows)===JSON.stringify(snap.rows)&&JSON.stringify(S.fristen)===JSON.stringify(snap.fristen)){S.at=new Date().toISOString();S.serverAt=snap.at||null;void syncSharedLearning().catch(e=>console.warn('Lernspeicher-Abgleich fehlgeschlagen',e));msg('Synchronisiert – Bestand ist aktuell.');return;}");
  const helper=require('fs').readFileSync(require('path').join(__dirname,'tablet-photo-preview.js'),'utf8');
  html=html.replace('</head>','<script>'+helper+'</script></head>');
  const editor=require('fs').readFileSync(require('path').join(__dirname,'tablet-photo-edit.js'),'utf8');
  html=html.replace('</head>','<script>'+editor+'</script><style>#cropStage{touch-action:none;-ms-touch-action:none;-webkit-user-select:none;user-select:none}#cropImage{pointer-events:none}</style></head>');
  const bitmapCalls=html.split('await createImageBitmap(file)').length-1;
  if(bitmapCalls!==2)throw Error('Foto-Decodierung wurde geändert');
  html=html.split('await createImageBitmap(file)').join('await tabletDecodePhoto(file)');
  if(html.split('await im.decode()').length!==4)throw Error('Foto-Editor wurde geändert');
  html=html.split('await im.decode()').join('await tabletImageReady(im)');
  const eventsStart=html.indexOf("$('cropStage').addEventListener('pointerdown'");
  const eventsEnd=html.indexOf("$('cropRotate').onclick",eventsStart);
  if(eventsStart<0||eventsEnd<0)throw Error('Foto-Auswahlereignisse fehlen');
  html=html.slice(0,eventsStart)+'tabletInstallCrop();'+html.slice(eventsEnd);
  const capture=require('fs').readFileSync(require('path').join(__dirname,'tablet-capture-fix.js'),'utf8');
  replaceOnce('function cropPoint(e){',capture+'\nfunction cropPoint(e){');
  html=html.replace('</head>','<style>'+
    '#cropModal,.tablet-series-modal{position:fixed;top:0;right:0;bottom:0;left:0;z-index:1000;display:block;background:#142536;color:white;padding:16px 12px;overflow:auto;-webkit-overflow-scrolling:touch;box-sizing:border-box}'+
    '#cropModal[hidden],.tablet-series-modal[hidden]{display:none!important}'+
    '#cropModal .crop-stage-wrap{display:block;text-align:center;overflow:hidden;margin:10px 0}'+
    '#cropModal .crop-stage{display:inline-block;position:relative;max-width:100%;max-height:none;vertical-align:top;overflow:hidden;touch-action:none}'+
    '#cropModal .crop-stage img{display:block;max-width:100%;max-height:42vh;width:auto;height:auto;pointer-events:none}'+
    '#cropModal .crop-box{box-shadow:none;border:2px solid #ffeb3b;box-sizing:border-box}'+
    '#cropModal .crop-actions{display:block}#cropModal .crop-actions button{width:48%;margin:1%;display:inline-block}#cropModal .crop-actions .crop-apply{width:98%}'+
    '.tablet-crop-controls label{display:inline-block;width:48%;margin:1%;vertical-align:top}.tablet-crop-controls input{display:block;width:100%;padding:0}'+
    '.tablet-series-modal button{display:block;width:100%;margin:10px 0;padding:14px}.tablet-series-modal img{max-width:100%;max-height:45vh}'+
    '</style></head>');
  replaceOnce("im.onload=()=>{cropRect=null;requestAnimationFrame(showCropRect)}",
    "im.onload=()=>{requestAnimationFrame(tabletCropInit)}");
  replaceOnce("if(im.complete&&im.naturalWidth)requestAnimationFrame(showCropRect)",
    "if(im.complete&&im.naturalWidth)requestAnimationFrame(tabletCropInit)");
  replaceOnce("b.style.height=cropRect.h+'px'}","b.style.height=cropRect.h+'px';tabletCropSync()}");
  replaceOnce("tabletInstallCrop();","tabletInstallCrop();tabletCropControls();");
  replaceOnce("im.src=cropSource;await tabletImageReady(im);cropRect=null;showCropRect()",
    "im.src=cropSource;await tabletImageReady(im);tabletCropInit()");
  replaceOnce("$('cropReset').onclick=()=>{cropRect=null;showCropRect()}",
    "$('cropReset').onclick=tabletCropInit");
  const cameraStart=html.indexOf('function startNativeCameraSeries()');
  const cameraEnd=html.indexOf('function nativeCameraJpegFile(',cameraStart);
  if(cameraStart<0||cameraEnd<0)throw Error('Kamera-Serienfunktion fehlt');
  html=html.slice(0,cameraStart)+'function startNativeCameraSeries(){return tabletStartSeries()}\n'+html.slice(cameraEnd);
  replaceOnce("$('bulkCameraOpen').onclick=act(()=>startCameraSeries('bulk'))",
    "$('bulkCameraOpen').onclick=act(()=>tabletStartSeries('bulk'))");
  replaceOnce("catch(e){err(Error('Lokaler Speicher nicht verfügbar: '+e.message));$('save').disabled=true}",
    "catch(e){console.error('Tablet-Startfehler',e);if(!db||!ready){err(Error('Lokale Datenbank konnte nicht geöffnet werden: '+(e.message||e)));$('save').disabled=true}else{msg('Daten sind geladen, aber die Anzeige konnte nicht vollständig aufgebaut werden: '+(e.message||e),true)}}");
  return html;
};
