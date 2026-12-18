(function () {
  var originals=new Map(), thumbs=new Map(), requests=new Map(), failed=new Map();
  var timer=0, busy=false;
  function keyFor(a){return String(a.id)+'|'+String(a.photoKey||'');}
  function remember(map,key,value,limit){
    if(map.has(key))map.delete(key);
    map.set(key,value);
    while(map.size>limit)map.delete(map.keys().next().value);
  }
  function local(a){
    var p=S.photos&&S.photos[a.id];
    if(!p)return '';
    var front=(p.gallery||[]).find(function(x){return x.role==='front';})||(p.gallery||[])[0];
    return p.data||(front&&front.data)||'';
  }
  function getPhoto(a){
    var key=keyFor(a), saved=local(a);
    if(saved)return Promise.resolve(saved);
    if(originals.has(key))return Promise.resolve(originals.get(key));
    if(requests.has(key))return requests.get(key);
    var job=api('photo',{id:a.id}).then(function(data){
      if(typeof data!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/i.test(data))throw Error('Kein Produktfoto');
      remember(originals,key,data,12);failed.delete(key);return data;
    }).then(function(data){requests.delete(key);return data;},function(error){
      requests.delete(key);remember(failed,key,Date.now(),80);throw error;
    });
    requests.set(key,job);return job;
  }
  function thumbnail(key,data){
    var cached=thumbs.get(key),signature=data.length+'|'+data.slice(-48);
    if(cached&&cached.signature===signature)return Promise.resolve(cached.image);
    return new Promise(function(resolve){
      var image=new Image();
      image.onload=function(){
        var result=data;
        try{
          var canvas=document.createElement('canvas'), size=96;
          canvas.width=size;canvas.height=size;
          var w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
          var side=Math.min(w,h);
          if(side>0){
            canvas.getContext('2d').drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,size,size);
            result=canvas.toDataURL('image/jpeg',0.75);
          }
        }catch(e){}
        remember(thumbs,key,{signature:signature,image:result},80);resolve(result);
      };
      image.onerror=function(){resolve('');};
      image.src=data;
    });
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(scan,150);}
  function visible(node){
    var r=node.getBoundingClientRect(),h=window.innerHeight||document.documentElement.clientHeight;
    return r.width>0&&r.height>0&&r.bottom>=0&&r.top<=h+60;
  }
  function paint(key,src){
    var matches=document.querySelectorAll('.tablet-photo-pending');
    for(var j=0;j<matches.length;j++){
      var target=matches[j];
      if(!target.__tabletArticle||keyFor(target.__tabletArticle)!==key)continue;
      var img=document.createElement('img');img.alt='Produktfoto '+target.__tabletArticle.name;img.src=src;
      target.textContent='';target.appendChild(img);target.classList.remove('tablet-photo-pending');
    }
  }
  function scan(){
    if(busy)return;
    var nodes=document.querySelectorAll('.tablet-photo-pending'), node=null;
    for(var i=0;i<nodes.length;i++){
      var candidate=nodes[i],a=candidate.__tabletArticle;
      if(!a||!visible(candidate))continue;
      var key=keyFor(a),last=failed.get(key)||0;
      if(last&&Date.now()-last<300000)continue;
      if(!local(a)&&(!navigator.onLine||!a.photoKey||!S.config.url))continue;
      node=candidate;break;
    }
    if(!node)return;
    var a=node.__tabletArticle,key=keyFor(a);
    var cached=thumbs.get(key),saved=local(a);
    if(cached&&(!saved||cached.signature===saved.length+'|'+saved.slice(-48))){
      paint(key,cached.image);schedule();return;
    }
    busy=true;
    getPhoto(a).then(function(data){return thumbnail(key,data);}).then(function(src){
      if(!src){remember(failed,key,Date.now(),80);return;}
      paint(key,src);
    }).catch(function(){remember(failed,key,Date.now(),80);}).then(function(){busy=false;schedule();});
  }
  window.tabletBindPhoto=function(thumb,a){
    thumb.classList.add('photo-thumb');thumb.classList.add('tablet-photo-pending');thumb.__tabletArticle=a;
    thumb.tabIndex=0;thumb.setAttribute('role','button');thumb.setAttribute('aria-label','Produktfoto von '+a.name+' öffnen');
    thumb.textContent='📦';
    var opening=false;
    var open=act(function(){
      if(opening)return;
      if(!local(a)&&!originals.has(keyFor(a))&&!navigator.onLine){msg('Für dieses Foto bitte WLAN verbinden.',true);return;}
      opening=true;
      return getPhoto(a).then(function(data){showPhotoPreview(data,a.name);})
        .finally(function(){opening=false;});
    });
    thumb.onclick=open;thumb.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};
    schedule();
  };
  window.addEventListener('scroll',schedule,true);
  window.addEventListener('resize',schedule);
  window.addEventListener('online',schedule);
  document.addEventListener('click',schedule,true);
})();
