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
write('index.html',html);
write('core.js',fs.readFileSync(require.resolve('core-js-bundle/minified.js')));
write('runtime.js',fs.readFileSync(require.resolve('regenerator-runtime/runtime.js')));
write('fetch.js',fs.readFileSync(require.resolve('whatwg-fetch/dist/fetch.umd.js')));
write('mhd-reminders.js',transpile(fs.readFileSync(path.join(__dirname,'../mhd-reminders.js'),'utf8')));
write('barcode.js',fs.readFileSync(path.join(__dirname,'../vendor/JsBarcode.all.min.js')));
for(const name of ['icon-192.png','icon-512.png'])write(name,fs.readFileSync(path.join(__dirname,'..',name)));
console.log('Tablet assets generated in '+out);
