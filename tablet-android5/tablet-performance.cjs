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
  // Fetch missing pictures only when explicitly opened.
  replaceOnce("if(cached?.data){im.src=cached.data;thumb.append(im)}\n  else{thumb.textContent='📦';if(a.photoKey)loadArticleThumb(a,im).then(()=>{if(S.photos[a.id]?.data){thumb.textContent='';thumb.append(im);im.src=S.photos[a.id].data}})}",
    "if(cached?.data||a.photoKey){tabletBindPhoto(thumb,a)}else{thumb.textContent='📦'}");
  const start="else{thumb.textContent='📦';if(a.photoKey)loadArticleThumb(a,im).then(data=>";
  const pos=html.indexOf(start), end=html.indexOf("const info=el('div',null,'resultinfo');",pos);
  if(pos<0||end<0||end-pos>1500)throw Error('MHD-Fotostelle fehlt');
  html=html.slice(0,pos)+"else{thumb.textContent='📦';if(a.photoKey)tabletBindPhoto(thumb,a)}"+html.slice(end);
  // An unchanged server snapshot need not rewrite the entire local photo store.
  const marker="if(!Array.isArray(snap.articles)||!Array.isArray(snap.rows))throw Error('Ungültige Serverdaten');";
  replaceOnce(marker,marker+
    "if(!S.queue.length&&!S.config.aiStockEnabled&&!Object.keys(S.idCorrections||{}).length&&!(S.articleMergeHistory||[]).length&&JSON.stringify(S.articles)===JSON.stringify(snap.articles)&&JSON.stringify(S.rows)===JSON.stringify(snap.rows)&&JSON.stringify(S.fristen)===JSON.stringify(snap.fristen)){S.at=new Date().toISOString();S.serverAt=snap.at||null;void syncSharedLearning().catch(e=>console.warn('Lernspeicher-Abgleich fehlgeschlagen',e));msg('Synchronisiert – Bestand ist aktuell.');return;}");
  const helper = function tabletBindPhoto(thumb,a) {
    const cached=S.photos[a.id]&&S.photos[a.id].data;
    thumb.classList.add('photo-thumb');thumb.tabIndex=0;
    thumb.setAttribute('role','button');thumb.setAttribute('aria-label','Produktfoto von '+a.name+' öffnen');
    if(cached){const image=el('img');image.alt='Produktfoto '+a.name;image.src=cached;thumb.append(image);}
    else thumb.textContent='📦';
    let loading=false;
    const open=async()=>{
      if(loading)return;
      const local=S.photos[a.id]&&S.photos[a.id].data;
      if(local){showPhotoPreview(local,a.name);return;}
      if(!navigator.onLine){msg('Foto ist noch nicht lokal gespeichert. Bitte WLAN verbinden.',true);return;}
      loading=true;thumb.textContent='…';
      try{const data=await loadArticleThumb(a,el('img'));if(data)showPhotoPreview(data,a.name);
        else msg('Foto konnte nicht geladen werden. Bitte Verbindung prüfen.',true);}
      finally{loading=false;if(thumb.isConnected&&!S.photos[a.id]?.data)thumb.textContent='📦';}
    };
    thumb.onclick=act(open);
    thumb.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();void open();}};
  };
  html=html.replace('</head>','<script>'+helper.toString()+'</script></head>');
  return html;
};
