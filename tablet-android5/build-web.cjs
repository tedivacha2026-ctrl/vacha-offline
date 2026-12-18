const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');
const preset = require('@babel/preset-env');
const acorn = require('acorn');
const out = path.join(__dirname, 'app/src/main/assets');
fs.mkdirSync(out, {recursive:true});
const write = (name, data) => fs.writeFileSync(path.join(out,name),data);
function transpile(source) {
  const code = babel.transformSync(source,{babelrc:false,configFile:false,sourceType:'script',presets:[[preset,{targets:{chrome:'37'},modules:false,bugfixes:true}]],compact:false}).code;
  acorn.parse(code,{ecmaVersion:5,allowReserved:true});
  return code;
}
let html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');

function addTabletButtonIcons(html) {
  const icon = (viewBox, body) => '<svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="' + viewBox + '" style="vertical-align:middle;margin-right:6px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round">' + body + '</svg>';
  const replacements = [
    ['🖼️ Barcodebild aus Galerie wählen', icon('0 0 24 24', '<path d="M3 5v14 M6 5v14 M10 5v14 M14 5v14 M17 5v14 M21 5v14"/>') + 'Barcodebild aus Galerie wählen'],
    ['📸 Mehrere Artikel erfassen', icon('0 0 24 24', '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>') + 'Mehrere Artikel erfassen']
  ];
  for (const pair of replacements) {
    if (html.split(pair[0]).length !== 2) throw Error('Tablet-Schaltfläche nicht eindeutig: ' + pair[0]);
    html = html.replace(pair[0], pair[1]);
  }
  return html;
}
html = addTabletButtonIcons(html);
html=patchTabletPresentation(html);
html=require('./tablet-performance.cjs')(html);
html=require('./tablet-mhd-barcode.cjs')(html);
// Keep the configured endpoint available to login and sync without displaying it.
html=html.replace(/<label>Web-App-Adresse \(endet auf \/exec\)<\/label>\s*<input id="url" type="url"[^>]*>/,
  '<input id="url" type="hidden">');
if (!html.includes('<input id="url" type="hidden">')) throw Error('Web-App-Adressfeld wurde nicht gefunden');
html=html.replace(/if\(location\.protocol==='https:'&&'serviceWorker'in navigator\)/g,"if(false)");
html=html.replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/gi,tag=>{
  if(tag.includes('mhd-reminders.js'))return '<script src="mhd-reminders.js"></script>';
  if(tag.includes('JsBarcode.all.min.js'))return '<script src="barcode.js"></script>';
  return '';
});
html=html.replace(/<script>([\s\S]*?)<\/script>/gi,(_,source)=>'<script>'+transpile(source).replace(/<\/script/gi,'<\\/script')+'</script>');
html=html.replace(/<head([^>]*)>/i,'<head$1><script src="core.js"></script><script src="runtime.js"></script><script src="fetch.js"></script><script src="compat.js"></script>');
html=html.replace('</head>','<style>body{min-width:0}.row,.two,.tabs,.stats{display:block!important}.row>* ,.two>*{margin-bottom:6px}.row button,.tabs button{width:100%}.row input[type=checkbox]{width:auto}.crop-modal{display:-webkit-flex;display:flex}</style></head>');
const tabletBuild = Number(process.env.GITHUB_RUN_NUMBER || 0);
if (!Number.isSafeInteger(tabletBuild) || tabletBuild < 0) throw Error('Ungültiger Tablet-Stand');
const updateUi=fs.readFileSync(path.join(__dirname,'tablet-update-ui.js'),'utf8').replace('__TABLET_BUILD__',String(tabletBuild));
html=html.replace('</head>','<script>'+transpile(updateUi)+'</script></head>');
const navigation=fs.readFileSync(path.join(__dirname,'tablet-navigation.js'),'utf8');
html=html.replace('</head>','<script>'+transpile(navigation)+'</script></head>');
const zxing=fs.readFileSync(require.resolve('@zxing/library/umd/index.min.js'),'utf8');
let zxingEs5=zxing;
try{acorn.parse(zxing,{ecmaVersion:5,allowReserved:true});}catch(e){zxingEs5=transpile(zxing);}
const quickBarcode=fs.readFileSync(path.join(__dirname,'tablet-mhd-barcode.js'),'utf8');
html=html.replace('</head>','<script>'+zxingEs5.replace(/<\/script/gi,'<\\/script')+'</script><script>'+transpile(quickBarcode)+'</script></head>');
html=html.replace('</head>','<script>'+transpile('('+installTabletPresentation.toString()+')();')+'</script></head>');
write('index.html',html);
write('core.js',fs.readFileSync(require.resolve('core-js-bundle/minified.js')));
write('runtime.js',fs.readFileSync(require.resolve('regenerator-runtime/runtime.js')));
write('fetch.js',fs.readFileSync(require.resolve('whatwg-fetch/dist/fetch.umd.js')));
write('mhd-reminders.js',transpile(fs.readFileSync(path.join(__dirname,'../mhd-reminders.js'),'utf8')));
write('barcode.js',fs.readFileSync(path.join(__dirname,'../vendor/JsBarcode.all.min.js')));
for(const name of ['icon-192.png','icon-512.png'])write(name,fs.readFileSync(path.join(__dirname,'..',name)));
console.log('Tablet assets generated in '+out);

function patchTabletPresentation(html) {
  function once(from, to) {
    if (html.split(from).length !== 2) throw Error('Tablet-Ansicht: Änderung nicht eindeutig: ' + from.slice(0, 65));
    html = html.replace(from, to);
  }
  once("barHeight=Math.max(32,Math.min(78,H-45-barY));let barcodeOK=false,barcodeType='';",
       "barHeight=Math.max(24,Math.min(78,H-((\$('price').value.trim()&&unitPriceText(q,u,p))?52:32)-barY));let barcodeOK=false,barcodeType='',printedBarWidth=0;".replace("\\$","$"));
  once("if(bits){ctx.fillStyle='#000';", "if(bits){printedBarWidth=bits.length*bw;ctx.fillStyle='#000';");
  once("ctx.drawImage(bc,m,barY,bc.width*scale,barHeight);barcodeOK=true;",
       "printedBarWidth=bc.width*scale;ctx.drawImage(bc,m,barY,printedBarWidth,barHeight);barcodeOK=true;");
  once("ctx.font='13px Arial';while(ctx.measureText(id).width>W-2*m&&Number(ctx.font.match(/\\d+/)[0])>9)ctx.font=(Number(ctx.font.match(/\\d+/)[0])-1)+'px Arial';ctx.fillText(id,m,barY+barHeight+3)",
       "let digitSize=22;ctx.font='bold '+digitSize+'px Arial';while(ctx.measureText(id).width>W-2*m&&digitSize>14){digitSize--;ctx.font='bold '+digitSize+'px Arial'}ctx.textAlign='center';ctx.fillText(id,Math.max(m+ctx.measureText(id).width/2,Math.min(W-m-ctx.measureText(id).width/2,m+printedBarWidth/2)),barY+barHeight+3);ctx.textAlign='left'");
  once('<div class="row"><button id="copy"',
       '<div class="tablet-label-shortcuts"><button type="button" id="tabletLabelActions" class="good">Druckoptionen anzeigen</button><button type="button" id="tabletLabelClose" class="secondary">Etikett schließen</button></div><div id="labelActions"><div class="row"><button id="copy"');
  once('>Etikettentext kopieren</button>', '>📋 Etikettentext kopieren</button>');
  once('>Etikett als Bild speichern</button>', '>💾 Etikett als Bild speichern</button>');
  once('>An Druck-App weitergeben</button>', '>📤 An Druck-App weitergeben</button>');
  once('>Über Android-Systemdruck</button>', '>🖨️ Über Android-Systemdruck</button>');
  once('>Direkt an QR380A senden</button>', '>🖨️ Direkt an QR380A senden</button>');
  once('</div><small>Für den Direktdruck:', '</div></div><small>Für den Direktdruck:');
  html = html.replace('</head>', '<style>' +
    '#edit.label-only{top:8px;bottom:8px;left:8px;right:8px;overflow-y:auto;-webkit-overflow-scrolling:touch;max-height:none;}' +
    '.tablet-label-shortcuts{display:none}.label-only .tablet-label-shortcuts{display:block}' +
    '#labelActions{padding:4px 0 8px}#labelActions button{min-height:44px}' +
    '.tv-button-icon{display:inline-block;vertical-align:middle;margin-right:7px;flex-shrink:0}' +
    '@media print{.tablet-label-shortcuts{display:none!important}}' +
    '</style></head>');
  return html;
}

function installTabletPresentation() {
  var paths = {
    '📤':'M12 16V3 M7 8l5-5 5 5 M4 14v7h16v-7',
    '📷':'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
    '📸':'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
    '🖼️':'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h1',
    '🖼':'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h1',
    '✂️':'M9 8l12 12 M9 16L21 4 M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    '✨':'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
    '🧠':'M12 5c-3-4-8-1-7 3-4 1-4 7 0 8 0 4 5 5 7 2V5z M12 5c3-4 8-1 7 3 4 1 4 7 0 8 0 4-5 5-7 2 M5 8l3 2 M19 8l-3 2',
    '💾':'M4 3h14l3 3v15H3V3z M7 3v7h10V3 M7 21v-8h10v8',
    '🏷️':'M3 4h9l9 9-8 8-10-10z M8 8h1',
    '🏷':'M3 4h9l9 9-8 8-10-10z M8 8h1',
    '📋':'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 11h8 M8 15h8',
    '🖨️':'M7 8V3h10v5 M6 17H3V9h18v8h-3 M7 14h10v7H7z M17 11h1',
    '🧾':'M5 3l2 2 3-2 2 2 3-2 2 2 2-2v18l-3-2-3 2-3-2-3 2-2-2z M8 9h8 M8 13h8',
    '🔔':'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20h4',
    '🔕':'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20h4 M3 3l18 18',
    '☑️':'M4 4h16v16H4z M7 12l3 3 7-7',
    '☑':'M4 4h16v16H4z M7 12l3 3 7-7',
    '📦':'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
    '🗑️':'M4 6h16 M9 6V3h6v3 M7 6l1 15h8l1-15 M10 10v7 M14 10v7',
    '🔎':'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M14 14l7 7'
  };
  var keys = Object.keys(paths).sort(function(a,b){return b.length-a.length;});
  var timer = 0;
  function refresh() {
    timer = 0;
    var nodes = document.querySelectorAll('button,summary,h3');
    for (var n=0;n<nodes.length;n++) {
      var el=nodes[n];
      for (var j=0;j<el.childNodes.length;j++) {
        var t=el.childNodes[j];
        if (t.nodeType!==3) continue;
        var value=t.nodeValue, key='', pos=-1;
        for(var k=0;k<keys.length;k++){pos=value.indexOf(keys[k]);if(pos>=0){key=keys[k];break;}}
        if(!key) continue;
        var ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
        svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','22');svg.setAttribute('height','22');
        svg.setAttribute('class','tv-button-icon');svg.setAttribute('aria-hidden','true');
        path.setAttribute('d',paths[key]);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
        path.setAttribute('stroke-width','2');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.appendChild(path);
        var frag=document.createDocumentFragment(), hidden=document.createElement('span');
        frag.appendChild(document.createTextNode(value.slice(0,pos)));frag.appendChild(svg);
        hidden.style.display='none';hidden.setAttribute('aria-hidden','true');hidden.textContent=key;frag.appendChild(hidden);
        frag.appendChild(document.createTextNode(value.slice(pos+key.length)));el.replaceChild(frag,t);
      }
    }
  }
  function start() {
    refresh();
    if(window.MutationObserver){new MutationObserver(function(){if(!timer)timer=setTimeout(refresh,150);}).observe(document.body,{childList:true,subtree:true,characterData:true});}
    document.addEventListener('click',function(e){
      if(e.target.id==='tabletLabelActions'){var a=document.getElementById('labelActions');if(a)a.scrollIntoView();}
      if(e.target.id==='tabletLabelClose'){var c=document.getElementById('close');if(c)c.click();}
    });
    var direct=document.getElementById('printBluetoothLabel');
    if(direct&&!window.TeamVachaNativePrinter&&!(navigator.serial&&navigator.serial.requestPort)){
      direct.disabled=true;direct.title='Diese Tablet-App hat keine Bluetooth-Druckschnittstelle.';
      var note=document.createElement('small');note.textContent='Direktdruck ist in dieser Tablet-App nicht verfügbar. Bitte eine Druck-App oder Android-Systemdruck verwenden, sofern unterstützt.';
      direct.parentNode.appendChild(note);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
}
