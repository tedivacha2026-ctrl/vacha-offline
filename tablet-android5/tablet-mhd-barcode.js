var tabletMhdBarcodeDrafts=new Map();
function tabletMhdBarcodeValue(raw){
  var value=articleCode(String(raw||'').trim());
  if(!/^\d{8,14}$/.test(value))throw Error('Bitte einen Barcode mit 8–14 Ziffern scannen.');
  return value;
}
function tabletMhdBarcodeOwner(articles,code,id){
  return articles.find(function(a){
    return a.id!==id&&(articleCode(a.id)===code||articleCode(a.secondaryBarcode)===code);
  });
}
async function tabletDecodeBarcodePhoto(file){
  var data=await new Promise(function(resolve,reject){
    var r=new FileReader();r.onload=function(){resolve(r.result);};r.onerror=function(){reject(Error('Foto konnte nicht gelesen werden.'));};r.readAsDataURL(file);
  });
  var image=await new Promise(function(resolve,reject){
    var im=new Image();im.onload=function(){resolve(im);};im.onerror=function(){reject(Error('Foto konnte nicht geöffnet werden.'));};im.src=data;
  });
  var scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
  if(scale<1){
    var resized=document.createElement('canvas');
    resized.width=Math.max(1,Math.round(image.naturalWidth*scale));
    resized.height=Math.max(1,Math.round(image.naturalHeight*scale));
    resized.getContext('2d').drawImage(image,0,0,resized.width,resized.height);
    var smaller=new Image();smaller.src=resized.toDataURL('image/jpeg',.92);
    await tabletImageReady(smaller);image=smaller;
  }
  if(window.ZXing&&window.ZXing.BrowserMultiFormatReader){
    var reader=new window.ZXing.BrowserMultiFormatReader();
    try{
      var result=await reader.decodeFromImageElement(image);
      return result.getText();
    }catch(ignore){}
    // Some cameras save the barcode sideways.
    for(var turn=1;turn<=3;turn++){
      try{
        var c=document.createElement('canvas'),w=image.naturalWidth,h=image.naturalHeight;
        c.width=turn%2?h:w;c.height=turn%2?w:h;
        var ctx=c.getContext('2d');ctx.translate(c.width/2,c.height/2);ctx.rotate(turn*Math.PI/2);ctx.drawImage(image,-w/2,-h/2);
        var rotated=new Image();rotated.src=c.toDataURL('image/jpeg',.9);
        await tabletImageReady(rotated);
        var found=await reader.decodeFromImageElement(rotated);return found.getText();
      }catch(ignore){}
    }
  }
  if(window.vachaBarcodeFromPhoto){var fallback=await window.vachaBarcodeFromPhoto(data);if(fallback)return fallback;}
  throw Error('Kein Barcode erkannt. Bitte näher und scharf fotografieren oder den Scanner verwenden.');
}
async function tabletMhdQueueBarcode(article,raw){
  var code=tabletMhdBarcodeValue(raw);
  if(syncing)throw Error('Abgleich läuft. Danach bitte erneut versuchen.');
  var latest=view().arts.find(function(a){return a.id===article.id;});
  if(!latest)throw Error('Artikel nicht mehr gefunden.');
  if(!articleNeedsBarcode(latest))throw Error('Dieser Artikel hat inzwischen einen Barcode.');
  if(pending(latest.id))throw Error('Für diesen Artikel ist noch ein Auftrag offen. Bitte zuerst synchronisieren.');
  if(tabletMhdBarcodeOwner(view().arts,code,latest.id))throw Error('Dieser Barcode gehört bereits zu einem anderen Artikel.');
  var w=who(),data={id:latest.id,secondaryBarcode:latest.secondaryBarcode||'',name:latest.name,
    quantity:latest.quantity??'',unit:latest.unit||'',price:latest.price??'',deposit:latest.deposit??'',mhds:[],who:w};
  var articleOp={uid:uid(),type:adminToken?'adminArticle':'article',localId:latest.id,data:data,
    base:adminToken?{name:latest.name,quantity:latest.quantity,unit:latest.unit,price:latest.price,deposit:latest.deposit}:{price:latest.price,deposit:latest.deposit}};
  var rekeyOp={uid:uid(),type:'barcode',localId:code,data:{oldId:latest.id,newId:code,who:w},depends:articleOp.uid};
  await update(function(n){
    if(n.queue.some(function(o){return o.localId===latest.id||o.data.id===latest.id||o.data.oldId===latest.id||o.data.newId===latest.id;}))throw Error('Für diesen Artikel ist inzwischen ein Auftrag offen.');
    if(tabletMhdBarcodeOwner(n.articles||[],code,latest.id))throw Error('Barcode bereits vergeben.');
    n.idCorrections=n.idCorrections||{};n.idCorrections[latest.id]=code;
    n.queue.push(articleOp,rekeyOp);
    if(n.photos[latest.id])n.photos[code]=Object.assign({},n.photos[latest.id],n.photos[code]||{});
  });
  tabletMhdBarcodeDrafts.delete(latest.id);
  msg('Barcode '+code+' lokal zugeordnet. MHD bleiben erhalten.');
  // The existing sync releases the barcode operation after the article is confirmed.
  if(navigator.onLine){
    void sync().then(function(){
      if(!syncing&&S.queue.some(function(o){return o.uid===rekeyOp.uid&&!o.depends&&!o.error;}))return sync();
    }).catch(function(e){console.warn('Barcode-Abgleich steht aus',e);});
  }
}
function tabletMhdBarcodeControls(a){
  var key=a.id,draft=tabletMhdBarcodeDrafts.get(key)||{open:false,code:'',status:''};
  tabletMhdBarcodeDrafts.set(key,draft);
  var host=document.createElement('div'),toggle=document.createElement('button'),panel=document.createElement('div');
  host.className='mhd-quick-data';toggle.type='button';toggle.className='secondary';toggle.textContent='🏷️ Barcode schnell hinzufügen';
  panel.hidden=!draft.open;
  var photo=document.createElement('button'),input=document.createElement('input'),file=document.createElement('input'),status=document.createElement('small'),save=document.createElement('button');
  photo.type='button';photo.className='secondary';photo.textContent='📷 Barcode fotografieren';
  file.type='file';file.accept='image/*';file.setAttribute('capture','environment');file.hidden=true;
  input.type='text';input.inputMode='numeric';input.autocomplete='off';input.placeholder='Handyscanner / Barcode';input.value=draft.code;
  input.setAttribute('aria-label','Barcode vom Handyscanner');
  status.setAttribute('aria-live','polite');status.textContent=draft.status;
  save.type='button';save.className='good';save.textContent='Barcode zuordnen';
  function report(t){draft.status=t;status.textContent=t;}
  function check(){
    try{var code=tabletMhdBarcodeValue(input.value);input.value=draft.code=code;report('Erkannt: '+code+' · Bitte zuordnen.');save.disabled=false;return code;}
    catch(e){save.disabled=true;report(e.message||String(e));return '';}
  }
  toggle.onclick=function(){draft.open=!draft.open;panel.hidden=!draft.open;if(draft.open)input.focus();};
  photo.onclick=function(){file.value='';file.click();};
  input.oninput=function(){draft.code=input.value;draft.status='';status.textContent='';save.disabled=!input.value.trim();};
  input.onkeydown=function(e){if(e.key==='Enter'||e.keyCode===13){e.preventDefault();if(check())save.focus();}};
  file.onchange=function(){
    var selected=file.files&&file.files[0];if(!selected)return;
    report('Barcode wird gelesen …');photo.disabled=true;save.disabled=true;
    tabletDecodeBarcodePhoto(selected).then(function(raw){input.value=String(raw);check();},function(e){report(e.message||String(e));})
      .then(function(){photo.disabled=false;file.value='';});
  };
  save.disabled=!draft.code;
  save.onclick=function(){
    var code=check();if(!code)return;
    save.disabled=true;
    tabletMhdQueueBarcode(a,code).catch(function(e){report(e.message||String(e));save.disabled=false;});
  };
  panel.appendChild(photo);panel.appendChild(file);
  var label=document.createElement('small');label.textContent='Handyscanner verwenden oder Barcode eingeben';panel.appendChild(label);panel.appendChild(input);
  panel.appendChild(status);panel.appendChild(save);host.appendChild(toggle);host.appendChild(panel);
  return host;
}
