(function(){
  var E=Element.prototype;
  if(!E.matches)E.matches=E.webkitMatchesSelector||E.msMatchesSelector;
  if(!E.closest)E.closest=function(s){var n=this;while(n&&n.nodeType===1){if(n.matches(s))return n;n=n.parentElement;}return null;};
  if(!E.remove)E.remove=function(){if(this.parentNode)this.parentNode.removeChild(this);};
  function append(){for(var i=0;i<arguments.length;i++){var n=arguments[i];this.appendChild(n&&n.nodeType?n:document.createTextNode(String(n)));}}
  if(!E.append)E.append=append;
  if(!E.replaceChildren)E.replaceChildren=function(){while(this.firstChild)this.removeChild(this.firstChild);append.apply(this,arguments);};
  if(!window.AbortController){window.AbortController=function(){var listeners=[];this.signal={aborted:false,addEventListener:function(t,f){if(t==='abort')listeners.push(f);},removeEventListener:function(t,f){listeners=listeners.filter(function(x){return x!==f;});}};this.abort=function(){this.signal.aborted=true;listeners.slice().forEach(function(f){f();});};};}
  if(!window.createImageBitmap)window.createImageBitmap=function(source){return new Promise(function(resolve,reject){
    var im=new Image(),url=typeof source==='string'?source:URL.createObjectURL(source),temporary=typeof source!=='string';
    im.onload=function(){if(temporary)URL.revokeObjectURL(url);im.width=im.naturalWidth;im.height=im.naturalHeight;im.close=function(){};resolve(im);};
    im.onerror=function(){if(temporary)URL.revokeObjectURL(url);reject(Error('Foto konnte nicht geöffnet werden.'));};im.src=url;
  });};
  if(!window.TextEncoder)window.TextEncoder=function(){this.encode=function(s){var t=unescape(encodeURIComponent(s)),a=new Uint8Array(t.length);for(var i=0;i<t.length;i++)a[i]=t.charCodeAt(i);return a;};};
})();
