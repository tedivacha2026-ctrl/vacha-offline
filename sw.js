importScripts('./mhd-reminders.js');const CACHE='vacha-offline-102';const FILES=["./", "./index.html", "./manifest.webmanifest", "./mhd-reminders.js", "./icon-192.png", "./icon-512.png", "./vendor/JsBarcode.all.min.js", "./ocr/local-recognition.js?v=20261129-5", "./ocr/tesseract.min.js", "./ocr/worker.min.js", "./ocr/core/tesseract-core-lstm.wasm.js", "./ocr/core/tesseract-core-lstm.wasm", "./ocr/lang/deu.traineddata.gz", "./ocr/lang/eng.traineddata.gz", "./ocr/LICENSE-tesseract-js.md", "./ocr/LICENSE-tesseract-core.txt", "./ocr/LICENSE-language-data.txt", "./ocr/LICENSE-language-data-eng.txt", "./ml/product-classifier.js?v=20261127-2", "./ml/tf.min.js", "./ml/tf-tflite.min.js", "./ml/vacha-product-model.tflite", "./ml/labels.json", "./ml/wasm/tflite_web_api_cc.js", "./ml/wasm/tflite_web_api_cc.wasm", "./ml/wasm/tflite_web_api_cc_simd.js", "./ml/wasm/tflite_web_api_cc_simd.wasm", "./ml/wasm/tflite_web_api_client.js"];self.addEventListener('install',e=>e.waitUntil((async()=>{const cache=await caches.open(CACHE);for(const path of FILES){const canonical=new URL(path,self.registration.scope),fresh=new URL(path,self.registration.scope);fresh.searchParams.set('v',CACHE);const response=await fetch(fresh,{cache:'reload'});if(!response.ok)throw Error('Precache fehlgeschlagen: '+path+' ('+response.status+')');await cache.put(canonical.href,response)}await self.skipWaiting()})()));async function checkMhdBackground(){if(typeof Notification==='undefined'||Notification.permission!=='granted')return;const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('vacha-offline-1',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('state'))r.result.createObjectStore('state')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});let notification=null;try{const tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),req=store.get('main');req.onsuccess=()=>{const state=req.result;if(!state?.config?.mhdNotifications||!(state.config.employeeToken||state.config.code)||!state.config.who?.trim())return;const seen=state.mhdNotified||{},due=self.VachaMhdReminders.getDue(state,new Date()).filter(x=>!seen[x.key]);if(!due.length)return;state.mhdNotified=Object.assign({},seen);for(const item of due)state.mhdNotified[item.key]=new Date().toISOString();store.put(state,'main');const names=[...new Set(due.map(x=>x.name))];notification={title:'Team Vacha · MHD-Kontrolle',body:due.length===1?due[0].label+' – '+due[0].name:(due.length+' Artikel benötigen eine Reduzierung: '+names.slice(0,3).join(', ')+(names.length>3?' und weitere':'')),tag:'mhd-reductions-'+new Date().toISOString().slice(0,10)}};await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Speicherfehler'))});if(notification)await self.registration.showNotification(notification.title,{body:notification.body,icon:'./icon-192.png',tag:notification.tag,data:{url:'./index.html?tab=mhd'}})}finally{db.close()}}
const TEAM_VACHA_SYNC_TAG='team-vacha-pending-sync';
function tvBackgroundOpenDb(){return new Promise((resolve,reject)=>{const request=indexedDB.open('vacha-offline-1',1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('state'))request.result.createObjectStore('state')};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
function tvBackgroundRead(db){return new Promise((resolve,reject)=>{const request=db.transaction('state').objectStore('state').get('main');request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error)})}
function tvBackgroundWrite(db,state){return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(state,'main');tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('IndexedDB write failed'))})}
async function tvBackgroundApi(state,action,data={}){const url=state?.config?.url,code=state?.config?.code,employeeToken=state?.config?.employeeToken;if(!url||!(code||employeeToken))throw Error('Team Vacha connection is missing');const response=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,...(employeeToken?{employeeToken}:{code}),...data}),redirect:'follow',credentials:'omit'});if(!response.ok)throw Error('Team Vacha HTTP '+response.status);const json=await response.json();if(!json.ok){const error=Error(json.error||'Team Vacha server error');error.server=true;throw error}return json.data}
function tvBackgroundRekey(state,oldId,newId){if(state.photos?.[oldId]){state.photos[newId]={...state.photos[oldId],...(state.photos[newId]||{})};delete state.photos[oldId]}for(const item of [...(state.ownAiExamples||[]),...(state.mhdLearningExamples||[])])if(item.barcode===oldId)item.barcode=newId}
async function runTeamVachaBackgroundSync(){
 const openClients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const visible=openClients.filter(client=>client.visibilityState==='visible');
 if(visible.length){for(const client of visible)client.postMessage({type:'team-vacha-background-sync-needed'});return}
 const db=await tvBackgroundOpenDb();
 try{
  let state=await tvBackgroundRead(db);if(!state?.config?.url||!(state.config.employeeToken||state.config.code))return;
  while(true){
   state=await tvBackgroundRead(db);
   const op=(state?.queue||[]).find(item=>!item.error&&!item.depends&&['article','status','barcode','photo'].includes(item.type));
   if(!op)break;
   try{
    const result=await tvBackgroundApi(state,'push',{op});
    const next=await tvBackgroundRead(db),id=result?.id;
    next.queue=(next.queue||[]).filter(item=>item.uid!==op.uid);
    for(const item of next.queue)if(item.depends===op.uid){item.depends='';if(id){item.data.id=id;item.localId=id}}
    if(op.type==='article'&&id&&op.localId!==id)tvBackgroundRekey(next,op.localId,id);
    await tvBackgroundWrite(db,next);
   }catch(error){
    if(!error?.server)throw error;
    const next=await tvBackgroundRead(db),item=(next.queue||[]).find(row=>row.uid===op.uid);
    if(item)item.error=error.message;
    await tvBackgroundWrite(db,next);
   }
  }
  state=await tvBackgroundRead(db);
  try{
   const snapshot=await tvBackgroundApi(state,'snapshot');
   if(Array.isArray(snapshot?.articles)&&Array.isArray(snapshot?.rows)){
    state.articles=snapshot.articles;state.rows=snapshot.rows;state.fristen=snapshot.fristen;state.serverAt=snapshot.at||null;state.at=new Date().toISOString();
    state.idCorrections=state.idCorrections||{};
    for(const [oldId,newId] of Object.entries(state.idCorrections))if(!(state.queue||[]).some(item=>item.type==='barcode'&&item.data.oldId===oldId&&item.data.newId===newId))delete state.idCorrections[oldId];
    await tvBackgroundWrite(db,state);
   }
  }catch(error){if(!error?.server)throw error}
 }finally{db.close()}
}

self.addEventListener('sync',event=>{if(event.tag===TEAM_VACHA_SYNC_TAG)event.waitUntil(runTeamVachaBackgroundSync())});
self.addEventListener('periodicsync',event=>{if(event.tag==='mhd-daily-check')event.waitUntil(checkMhdBackground())});self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const target=new URL('./index.html?tab=mhd',self.registration.scope).href,windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){if('focus'in client){await client.focus();if('navigate'in client)await client.navigate(target);return}}await self.clients.openWindow(target)})())});self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('vacha-offline-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).catch(()=>e.request.mode==='navigate'?caches.match('./index.html'):Response.error())))});
