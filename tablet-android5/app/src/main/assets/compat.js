(function(){
  // WebView fetch is subject to cross-origin restrictions on Google redirects.
  // Use the native transport for Apps Script POST requests only.
  if(window.TabletScriptTransport && window.fetch){
    var originalFetch=window.fetch, pending={}, sequence=0;
    window.__tabletReply=function(id,status,body,error){
      var p=pending[id]; if(!p)return;
      delete pending[id]; if(p.signal && p.abort)p.signal.removeEventListener('abort',p.abort);
      if(error){p.reject(new Error('Apps-Script-Verbindung: '+error));return;}
      p.resolve({ok:status>=200&&status<300,status:status,
        text:function(){return Promise.resolve(body);},
        json:function(){return Promise.resolve().then(function(){
          if(/^\s*</.test(body))throw new Error('Google liefert eine Webseite statt Daten. Bitte /exec-Adresse und Bereitstellungsrechte prüfen.');
          return JSON.parse(body);
        });}});
    };
    window.fetch=function(url,options){
      if(typeof url!=='string'|| !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?:\?[^#]*)?$/.test(url)
          || !options || String(options.method||'GET').toUpperCase()!=='POST' || typeof options.body!=='string')
        return originalFetch.apply(window,arguments);
      return new Promise(function(resolve,reject){
        var id=String(++sequence),signal=options.signal;
        if(signal&&signal.aborted){reject(new Error('Abgebrochen'));return;}
        var abort=function(){delete pending[id];reject(new Error('Abgebrochen'));};
        pending[id]={resolve:resolve,reject:reject,signal:signal,abort:abort};
        if(signal)signal.addEventListener('abort',abort);
        try{window.TabletScriptTransport.post(id,url,options.body);}
        catch(e){delete pending[id];if(signal)signal.removeEventListener('abort',abort);reject(e);}
      });
    };
  }
  var E=Element.prototype;
  if(!E.matches)E.matches=E.webkitMatchesSelector||E.msMatchesSelector;
  if(!E.closest)E.closest=function(s){var n=this;while(n&&n.nodeType===1){if(n.matches(s))return n;n=n.parentElement;}return null;};
  if(!E.remove)E.remove=function(){if(this.parentNode)this.parentNode.removeChild(this);};
  function append(){for(var i=0;i<arguments.length;i++){var n=arguments[i];this.appendChild(n&&n.nodeType?n:document.createTextNode(String(n)));}}
  if(!E.append)E.append=append;
  if(!E.replaceChildren)E.replaceChildren=function(){while(this.firstChild)this.removeChild(this.firstChild);append.apply(this,arguments);};
  if(!E.prepend)E.prepend=function(){
    var before=this.firstChild;
    for(var i=0;i<arguments.length;i++){
      var n=arguments[i];
      this.insertBefore(n&&n.nodeType?n:document.createTextNode(String(n)),before);
    }
  };
  if(window.NodeList&&!NodeList.prototype.forEach)NodeList.prototype.forEach=function(fn,receiver){
    for(var i=0;i<this.length;i++)fn.call(receiver,this[i],i,this);
  };
  if(window.Node&&!('isConnected' in Node.prototype)){
    try{Object.defineProperty(Node.prototype,'isConnected',{configurable:true,get:function(){
      return this.ownerDocument?this.ownerDocument.documentElement.contains(this):this.nodeType===9;
    }});}catch(ignore){}
  }
  if(!window.AbortController){window.AbortController=function(){var listeners=[];this.signal={aborted:false,addEventListener:function(t,f){if(t==='abort')listeners.push(f);},removeEventListener:function(t,f){listeners=listeners.filter(function(x){return x!==f;});}};this.abort=function(){this.signal.aborted=true;listeners.slice().forEach(function(f){f();});};};}
  if(!window.createImageBitmap)window.createImageBitmap=function(source){return new Promise(function(resolve,reject){
    var im=new Image(),url=typeof source==='string'?source:URL.createObjectURL(source),temporary=typeof source!=='string';
    im.onload=function(){if(temporary)URL.revokeObjectURL(url);im.width=im.naturalWidth;im.height=im.naturalHeight;im.close=function(){};resolve(im);};
    im.onerror=function(){if(temporary)URL.revokeObjectURL(url);reject(Error('Foto konnte nicht geöffnet werden.'));};im.src=url;
  });};
  if(!window.TextEncoder)window.TextEncoder=function(){this.encode=function(s){var t=unescape(encodeURIComponent(s)),a=new Uint8Array(t.length);for(var i=0;i<t.length;i++)a[i]=t.charCodeAt(i);return a;};};
})();
