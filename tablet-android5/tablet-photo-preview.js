(function () {
  var originals=new Map(),thumbs=new Map(),requests=new Map(),failed=new Map();
  var timer=0,active=0,cacheOpening=null,writes=0;
  function remember(map,key,value,limit){
    if(map.has(key))map.delete(key);
    map.set(key,value);
    while(map.size>limit)map.delete(map.keys().next().value);
  }
  function local(a){
    var p=S.photos&&S.photos[a.id];
    if(!p)return '';
    var gallery=p.gallery||[],front=gallery.find(function(x){return x.role==='front';})||gallery[0];
    return p.data||(front&&front.data)||'';
  }
  function keyFor(a){
    var data=local(a);
    return String(a.id)+'|'+String(a.photoKey||'')+(data?'|'+data.length+'|'+data.slice(-48):'');
  }
  function cacheDb(){
    if(cacheOpening)return cacheOpening;
    cacheOpening=new Promise(function(resolve){
      try{
        if(!window.indexedDB){resolve(null);return;}
        var r=indexedDB.open('team-vacha-thumbnails-1',1);
        r.onupgradeneeded=function(){
          var store=r.result.createObjectStore('thumbs',{keyPath:'key'});
          store.createIndex('time','time');
        };
        r.onsuccess=function(){var db=r.result;db.onversionchange=function(){db.close();cacheOpening=null;};resolve(db);};
        r.onerror=r.onblocked=function(){resolve(null);};
      }catch(e){resolve(null);}
    });
    return cacheOpening;
  }
  function readThumb(key){
    return cacheDb().then(function(db){return new Promise(function(resolve){
      if(!db){resolve('');return;}
      try{
        var r=db.transaction('thumbs','readonly').objectStore('thumbs').get(key);
        r.onsuccess=function(){resolve(r.result&&r.result.data||'');};
        r.onerror=function(){resolve('');};
      }catch(e){resolve('');}
    });});
  }
  function writeThumb(key,data){
    if(!data)return;
    void cacheDb().then(function(db){
      if(!db)return;
      try{
        var tx=db.transaction('thumbs','readwrite'),store=tx.objectStore('thumbs');
        store.put({key:key,data:data,time:Date.now()});
        if(++writes%25===0){
          var count=store.count();
          count.onsuccess=function(){
            var extra=count.result-500;if(extra<=0)return;
            var cursor=store.index('time').openCursor();
            cursor.onsuccess=function(){var c=cursor.result;if(c&&extra-->0){c.delete();c.continue();}};
          };
        }
      }catch(e){}
    }).catch(function(){});
  }
  function getPhoto(a){
    var key=keyFor(a),saved=local(a);
    if(saved)return Promise.resolve(saved);
    if(originals.has(key))return Promise.resolve(originals.get(key));
    if(requests.has(key))return requests.get(key);
    var job=api('photo',{id:a.id}).then(function(data){
      if(typeof data!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/i.test(data))throw Error('Kein Produktfoto');
      remember(originals,key,data,3);failed.delete(key);return data;
    }).then(function(data){requests.delete(key);return data;},function(error){
      requests.delete(key);throw error;
    });
    requests.set(key,job);return job;
  }
  function thumbnail(data){
    return new Promise(function(resolve){
      var image=new Image();
      image.onload=function(){
        var result='';
        try{
          var c=document.createElement('canvas'),size=112,w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
          if(w&&h){
            c.width=size;c.height=size;
            var ctx=c.getContext('2d'),scale=Math.min(size/w,size/h),cw=w*scale,ch=h*scale;
            ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
            ctx.drawImage(image,(size-cw)/2,(size-ch)/2,cw,ch);
            result=c.toDataURL('image/jpeg',0.72);
          }
        }catch(e){}
        resolve(result);
      };
      image.onerror=function(){resolve('');};image.src=data;
    });
  }
  function schedule(){
    if(timer)return;
    timer=setTimeout(function(){timer=0;scan();},35);
  }
  function visible(node){
    var r=node.getBoundingClientRect(),h=window.innerHeight||document.documentElement.clientHeight;
    return r.width>0&&r.height>0&&r.bottom>=-80&&r.top<=h+120;
  }
  function paint(key,src){
    var nodes=document.querySelectorAll('.tablet-photo-pending');
    for(var j=0;j<nodes.length;j++){
      var target=nodes[j];
      if(!target.__tabletArticle||keyFor(target.__tabletArticle)!==key)continue;
      var img=document.createElement('img');img.alt='Produktfoto '+target.__tabletArticle.name;img.src=src;
      target.__tabletThumb=src;target.textContent='';target.appendChild(img);target.classList.remove('tablet-photo-pending');
    }
  }
  function load(a,key){
    if(thumbs.has(key)){paint(key,thumbs.get(key));return;}
    active++;
    var job=readThumb(key).then(function(cached){
      if(cached)return cached;
      if(!local(a)&&(!navigator.onLine||!a.photoKey||!S.config.url))return '';
      return getPhoto(a).then(thumbnail).then(function(src){if(src)writeThumb(key,src);return src;});
    }).then(function(src){
      if(src){remember(thumbs,key,src,160);paint(key,src);failed.delete(key);}
      else remember(failed,key,Date.now(),160);
    }).catch(function(){remember(failed,key,Date.now(),160);});
    job.then(function(){active--;loading.delete(key);schedule();});
    loading.set(key,job);
  }
  var loading=new Map();
  function scan(){
    var nodes=document.querySelectorAll('.tablet-photo-pending');
    for(var i=0;i<nodes.length&&active<3;i++){
      var node=nodes[i],a=node.__tabletArticle;if(!a||!visible(node))continue;
      var key=keyFor(a),last=failed.get(key)||0;
      if(loading.has(key)||(last&&Date.now()-last<60000))continue;
      load(a,key);
    }
  }
  window.tabletBindPhoto=function(thumb,a){
    thumb.classList.add('photo-thumb');thumb.classList.add('tablet-photo-pending');thumb.__tabletArticle=a;
    thumb.tabIndex=0;thumb.setAttribute('role','button');thumb.setAttribute('aria-label','Produktfoto von '+a.name+' öffnen');
    thumb.textContent='📦';
    var opening=false;
    var open=act(function(){
      if(opening)return;
      var preview=thumb.__tabletThumb||'',overlay=null;
      if(preview){
        showPhotoPreview(preview,a.name);
        var dialogs=document.querySelectorAll('.crop-modal[role="dialog"]');
        overlay=dialogs[dialogs.length-1];
        if(overlay){overlay.style.top='0';overlay.style.right='0';overlay.style.bottom='0';overlay.style.left='0';
          overlay.style.display='block';overlay.style.overflow='auto';}
      }
      if(!local(a)&&!originals.has(keyFor(a))&&!navigator.onLine){if(!preview)msg('Für dieses Foto bitte WLAN verbinden.',true);return;}
      opening=true;
      return getPhoto(a).then(function(data){
        if(overlay){var img=overlay.querySelector('img');if(img)img.src=data;}
        else showPhotoPreview(data,a.name);
      }).finally(function(){opening=false;});
    });
    thumb.onclick=open;thumb.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};
    schedule();
  };
  window.addEventListener('scroll',schedule,true);
  window.addEventListener('resize',schedule);
  window.addEventListener('online',function(){failed.clear();schedule();});
  document.addEventListener('click',schedule,true);
})();
