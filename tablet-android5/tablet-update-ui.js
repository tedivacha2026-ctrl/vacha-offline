(function () {
  var bundled = __TABLET_BUILD__, timer;
  function start() {
    var panel=document.createElement('section'), title=document.createElement('strong');
    var status=document.createElement('small'), button=document.createElement('button');
    panel.id='tabletUpdatePanel';
    panel.style.cssText='margin:6px;padding:10px;background:#fff3cd;color:#513c00;border-radius:8px;font:15px Arial';
    title.style.display='block';
    status.setAttribute('role','status');
    status.style.cssText='display:block;margin:6px 0';
    button.type='button';button.textContent='Jetzt nach Updates suchen';
    button.style.cssText='width:auto;padding:8px 12px;background:#1766aa;color:white;border:0;border-radius:6px';
    panel.appendChild(title);panel.appendChild(status);panel.appendChild(button);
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
      else if(s.state==='current')status.textContent='Kein neueres Update verfügbar.';
      else status.textContent='Update-Prüfung steht aus.';
      timer=setTimeout(refresh,s.checking?1000:15000);
    }
    button.onclick=function(){status.textContent='Suche nach Updates …';button.disabled=true;try{window.TabletUpdates.checkNow();}catch(e){status.textContent='Update-Prüfung konnte nicht gestartet werden.';button.disabled=false;return;}clearTimeout(timer);timer=setTimeout(refresh,400);};
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
