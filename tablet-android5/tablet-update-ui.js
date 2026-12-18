(function () {
  var bundled = __TABLET_BUILD__, timer;
  function start() {
    var panel=document.createElement('div'), info=document.createElement('div'), title=document.createElement('strong');
    var status=document.createElement('small'), button=document.createElement('button');
    panel.id='tabletUpdatePanel';
    panel.style.cssText='display:table;box-sizing:border-box;width:calc(100% - 8px);margin:4px;padding:4px 7px;background:#eef4fa;color:#164c83;border:1px solid #c8d8e6;border-radius:6px;font:12px Arial;';
    info.style.cssText='display:table-cell;vertical-align:middle;word-wrap:break-word;';
    title.style.cssText='display:block;font-size:12px;line-height:1.2;';
    status.setAttribute('role','status');
    status.style.cssText='display:block;margin:2px 0 0;font:11px Arial;line-height:1.2;';
    button.type='button';button.textContent='Jetzt nach Updates suchen';
    button.style.cssText='display:table-cell;width:auto;max-width:145px;margin:0 0 0 6px;padding:5px 8px;background:#1766aa;color:white;border:0;border-radius:5px;font:12px Arial;line-height:1.2;vertical-align:middle;';
    info.appendChild(title);info.appendChild(status);panel.appendChild(info);panel.appendChild(button);
    document.body.insertBefore(panel,document.body.firstChild);
    function refresh() {
      clearTimeout(timer);
      var bridge=window.TabletUpdates, s;
      if(!bridge){title.textContent='Tablet-Stand '+bundled;status.textContent='Update-Prüfung benötigt Tablet 5 oder neuer.';button.disabled=true;return;}
      try{s=JSON.parse(bridge.getStatus());}catch(e){status.textContent='Update-Status konnte nicht gelesen werden.';return;}
      var current=Math.max(Number(s.installed)||0,bundled);
      title.textContent='Tablet '+s.native+' · Stand '+current;
      button.disabled=!!s.checking;
      if(s.state==='error')status.textContent='Update-Prüfung fehlgeschlagen: '+(s.detail||'Verbindung prüfen.');
      else if(s.state==='incompatible')status.textContent='Neuer Stand benötigt eine neuere Android-App.';
      else if(s.state==='ready'||Number(s.staged)>current)status.textContent='Update '+s.staged+' geladen. App vollständig schließen und erneut öffnen.';
      else if(s.state==='downloading')status.textContent='Update '+s.remote+' wird geladen …';
      else if(s.checking||s.state==='checking')status.textContent='Suche nach Updates …';
      else if(s.state==='current')status.textContent='Aktuell';
      else status.textContent='Update-Prüfung steht aus.';
      timer=setTimeout(refresh,s.checking?1000:15000);
    }
    button.onclick=function(){status.textContent='Suche nach Updates …';button.disabled=true;try{window.TabletUpdates.checkNow();}catch(e){status.textContent='Update-Prüfung konnte nicht gestartet werden.';button.disabled=false;return;}clearTimeout(timer);timer=setTimeout(refresh,400);};
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
