// Team Vacha – serverseitiger Lernspeicher. Keine Zugangsdaten in dieser Datei.
// Einbindung: in bestehendem doPost NACH erfolgreicher serverseitiger Autorisierung:
// if (d.action === 'learningUpload') return reply({ok:true,data:tvLearnUpload_(d.sample)});
// if (d.action === 'learningStatus') { vorhandene Admin-Token-Prüfung anwenden;
//   return reply({ok:true,data:tvLearnStatus_()}); }
// if (d.action === 'learningModel') return reply({ok:true,data:tvLearnModel_()});
// Alle Routen nur nach serverseitiger Prüfung des aktiven Mitarbeiters bzw. der Session.
// learningCapabilities -> tvLearnCapabilities_(); learningArchivePut -> tvLearnArchivePut_(d.sample);
// learningArchiveList -> tvLearnArchiveList_(d.articleId); learningArchiveGet -> tvLearnArchiveGet_(d.articleId,d.key).
// learningStatus und learningPhotoDelete ausschließlich mit geprüftem Admin-Token. Keine öffentliche Dateifreigabe.
// In Script Properties TV_LEARNING_FOLDER_ID setzen; niemals an Browser ausgeben.
function tvLearnFolder_() {
  const id=PropertiesService.getScriptProperties().getProperty('TV_LEARNING_FOLDER_ID');
  if(!id)throw Error('Lernspeicher nicht eingerichtet');
  const folder=DriveApp.getFolderById(id);
  if(folder.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Lernordner ist nicht privat');
  return folder;
}
function tvLearnHash_(v) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,v,Utilities.Charset.UTF_8)
    .map(x=>('0'+((x+256)%256).toString(16)).slice(-2)).join('');
}
function tvLearnDate_(v) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return '';
  const d=new Date(v+'T00:00:00Z');
  return !isNaN(d.getTime())&&d.toISOString().slice(0,10)===v?v:'';
}
function tvLearnUpload_(raw) {
  if(!raw||!['product','mhd','category','list'].includes(raw.kind))throw Error('Ungültiger Lernbeispieltyp');
  const s={kind:raw.kind};
  for(const [k,max] of Object.entries({barcode:60,name:150,quantity:40,unit:10,price:40,deposit:40,role:20,correctLabel:12000,ocrText:12000,source:50,date:10})){
    if(raw[k]!=null)s[k]=String(raw[k]).slice(0,max);
  }
  if(!s.name||typeof raw.image!=='string'||raw.image.length>2200000||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(raw.image))throw Error('Lernbild fehlt oder ungültig');
  if(s.kind==='mhd'&&!tvLearnDate_(s.date||''))throw Error('Bestätigtes MHD fehlt');
  if(s.kind==='category'&&!['Beauty_PersonalCare','Food_Snacks','Household_Cleaning','Pet_Food'].includes(s.correctLabel))throw Error('Ungültige Produktgruppe');
  if(s.kind==='list'&&(!s.ocrText||!s.correctLabel))throw Error('Gelesener und geprüfter Listentext fehlen');
  s.image=raw.image;
  const bytes=Utilities.base64Decode(s.image.split(',')[1]);
  if(bytes.length<4||((bytes[0]+256)%256)!==255||((bytes[1]+256)%256)!==216)throw Error('Ungültiges JPEG');
  // Inhaltlicher Hash, unabhängig von Gerät und lokaler ID.
  const hash=tvLearnHash_(JSON.stringify(s)),name=s.kind+'-'+hash+'.json',lock=LockService.getScriptLock();
  lock.waitLock(15000);
  let duplicate=false;
  try{
    const folder=tvLearnFolder_();
    if(folder.getFilesByName(name).hasNext())duplicate=true;
    else{s.receivedAt=new Date().toISOString();folder.createFile(name,JSON.stringify(s),MimeType.PLAIN_TEXT);}
  }finally{lock.releaseLock()}
  let modelStatus='';
  if(s.kind==='product'&&s.ocrText){
    try{if(!tvLearnReadProductModel_())modelStatus=tvLearnTrainProductText().status||'';}
    catch(e){console.log('Product model deferred: '+String(e&&e.message||e));}
  }
  return {accepted:true,duplicate,key:hash,modelStatus};
}
function tvLearnReadModel_(){
  const files=tvLearnFolder_().getFilesByName('ocr-date-model.json');
  if(!files.hasNext())return null;
  return JSON.parse(files.next().getBlob().getDataAsString());
}
function tvLearnReadProductModel_(){
  const files=tvLearnFolder_().getFilesByName('product-text-model.json');
  return files.hasNext()?JSON.parse(files.next().getBlob().getDataAsString()):null;
}
function tvLearnTokens_(text){
  const stop={der:1,die:1,das:1,und:1,mit:1,für:1,from:1,the:1,und:1,bei:1,auf:1,je:1,pro:1};
  return [...new Set(String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .match(/[a-z0-9]{2,}/g)||[])].filter(t=>!stop[t]).slice(0,100);
}
function tvLearnProductKey_(s){
  return String(s.barcode||'').replace(/\D/g,'')||(
    String(s.name||'').toLowerCase().replace(/[^a-z0-9äöüß]+/g,' ').trim()+'|'+String(s.quantity||'')+'|'+String(s.unit||'').toLowerCase()
  );
}
function tvLearnProductScore_(query,item){
  const a=new Set(query||[]),b=new Set(item.tokens||[]);if(!a.size||!b.size)return 0;
  let hit=0;for(const t of a)if(b.has(t))hit++;
  return hit/(a.size+b.size-hit);
}
function tvLearnTrainProductText(){
  const folder=tvLearnFolder_(),files=folder.getFiles(),rows=[],started=Date.now();
  while(files.hasNext()){
    if(Date.now()-started>180000)throw Error('Trainingsscan zu groß; Lernspeicher benötigt Indexierung');
    const f=files.next();if(!/^product-[0-9a-f]{64}\.json$/.test(f.getName()))continue;
    const s=JSON.parse(f.getBlob().getDataAsString()),tokens=tvLearnTokens_(s.ocrText);
    if(s.name&&tokens.length>=3)rows.push({key:tvLearnProductKey_(s),barcode:s.barcode||'',name:s.name,
      quantity:s.quantity??'',unit:s.unit||'',price:s.price??'',deposit:s.deposit??'',tokens});
  }
  const grouped={};for(const r of rows){const key=r.key;if(!grouped[key]||r.tokens.length>grouped[key].tokens.length)grouped[key]=r;}
  const items=Object.values(grouped).sort((a,b)=>a.key.localeCompare(b.key)).slice(0,500);
  if(rows.length<1||items.length<1)return {status:'not-enough-data',examples:rows.length,products:items.length};
  // Check that confirmed rows retrieve their own confirmed product label with adequate text overlap.
  let checked=0,correct=0;
  for(const row of rows){
    const ranked=items.map(item=>({item,score:tvLearnProductScore_(row.tokens,item)})).sort((a,b)=>b.score-a.score);
    if(!ranked.length||ranked[0].score<0.28)continue;
    checked++;if(ranked[0].item.key===row.key)correct++;
  }
  const accuracy=checked?correct/checked:0;
  // Confirmed examples form a lookup memory; client-side text suggestions require a high score and clear margin.
  const model={version:'product-text-'+new Date().toISOString(),trainedAt:new Date().toISOString(),
    examples:rows.length,products:items.length,validation:{checked,correct,accuracy},
    items:items.map(({key,barcode,name,quantity,unit,price,deposit,tokens})=>({key,barcode,name,quantity,unit,price,deposit,tokens}))};
  const lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    const existing=folder.getFilesByName('product-text-model.json');
    if(existing.hasNext()){const f=existing.next();f.makeCopy('product-text-model-backup-'+Date.now()+'.json',folder);f.setContent(JSON.stringify(model));}
    else folder.createFile('product-text-model.json',JSON.stringify(model),MimeType.PLAIN_TEXT);
  }finally{lock.releaseLock()}
  return {status:'published',examples:rows.length,products:items.length,validation:model.validation};
}
function tvLearnTrainAll(){
  const date=tvLearnTrainOcr();
  const product=tvLearnTrainProductText();
  return {date,product};
}

function tvLearnModel_(){
  const m=tvLearnReadModel_(),productText=tvLearnReadProductModel_();
  if(!m&&!productText)return null;
  return {version:m?.version||productText?.version||'learning-v1',map:m?.map||{},trainedAt:m?.trainedAt||productText?.trainedAt||'',productText:productText?{version:productText.version,trainedAt:productText.trainedAt,validation:productText.validation,items:productText.items}:null};
}
function tvLearnStatus_(){
  const files=tvLearnFolder_().getFiles(),counts={product:0,mhd:0,category:0,list:0,recent:0};
  const since=Date.now()-7*86400000;
  while(files.hasNext()){const f=files.next(),match=f.getName().match(/^(product|mhd|category|list)-[0-9a-f]{64}\.json$/);if(!match)continue;
    counts[match[1]]++;if(f.getDateCreated().getTime()>=since)counts.recent++;
  }
  const m=tvLearnReadModel_();
  return {counts,trainingEnabled:ScriptApp.getProjectTriggers().some(t=>['tvLearnTrainAll','tvLearnTrainOcr'].includes(t.getHandlerFunction())),
    model:m?{version:m.version,trainedAt:m.trainedAt,validation:m.validation}:null,
    productModel:(()=>{const p=tvLearnReadProductModel_();return p?{version:p.version,trainedAt:p.trainedAt,examples:p.examples,products:p.products,validation:p.validation}:null})()};
}
// Eigenständiges, kleines OCR-Korrekturmodell. Es trainiert KEIN neuronales Bildmodell.
// Gelernt werden Buchstaben->Ziffern-Verwechslungen in klar segmentierten Datumsstempeln.
function tvLearnCandidates_(text,map){
  const out=[];
  const tokens=String(text||'').match(/[0-9A-Za-z]{1,2}[.\/-][0-9A-Za-z]{1,2}[.\/-](?:[0-9A-Za-z]{4}|[0-9A-Za-z]{2})(?![0-9A-Za-z])/g)||[];
  for(const t of tokens){
    const p=t.toUpperCase().replace(/[A-Z]/g,c=>map[c]||c).split(/[.\/-]/);
    if(!p.every(x=>/^\d+$/.test(x)))continue;
    const iso=(p[2].length===2?'20':'')+p[2]+'-'+p[1].padStart(2,'0')+'-'+p[0].padStart(2,'0');
    if(tvLearnDate_(iso)&&!out.includes(iso))out.push(iso);
  }return out;
}
function tvLearnTrainOcr(){
  const folder=tvLearnFolder_(),files=folder.getFiles(),rows=[],started=Date.now();
  // Begrenzte Laufzeit; kein unkontrolliertes Überschreiten von Apps-Script-Limits.
  while(files.hasNext()){
    if(Date.now()-started>180000)throw Error('Trainingsscan zu groß; inkrementellen Index einrichten');
    const f=files.next();if(!/^mhd-[0-9a-f]{64}\.json$/.test(f.getName()))continue;
    const s=JSON.parse(f.getBlob().getDataAsString());
    if(s.ocrText&&tvLearnDate_(s.date)&&s.name)rows.push(s);
  }
  if(rows.length<100)return {status:'not-enough-data',count:rows.length};
  // Gleiche Artikel bleiben in derselben Teilmenge; Testdaten sind nicht Trainingsdaten.
  const split=s=>parseInt(tvLearnHash_(String(s.barcode||s.name).toLowerCase()).slice(0,8),16)%5;
  const train=rows.filter(s=>split(s)!==0),test=rows.filter(s=>split(s)===0);
  if(train.length<75||test.length<20)return {status:'not-enough-validation'};
  const tally={};
  for(const s of train){
    const [y,m,d]=s.date.split('-'),target=[d,m,y];
    const tokens=String(s.ocrText).toUpperCase().match(/[0-9A-Z]{2}[.\/-][0-9A-Z]{2}[.\/-](?:[0-9A-Z]{4}|[0-9A-Z]{2})(?![0-9A-Z])/g)||[];
    if(tokens.length!==1)continue;
    const p=tokens[0].split(/[.\/-]/),t=[target[0],target[1],p[2].length===2?y.slice(2):y];
    const a=p.join(''),b=t.join('');
    if(a.length!==b.length||[...a].some((c,i)=>/\d/.test(c)&&c!==b[i]))continue;
    for(let i=0;i<a.length;i++)if(/[A-Z]/.test(a[i])){const x=tally[a[i]]||(tally[a[i]]={});x[b[i]]=(x[b[i]]||0)+1;}
  }
  const map={};
  for(const c in tally){const pairs=Object.entries(tally[c]).sort((a,b)=>b[1]-a[1]),total=pairs.reduce((n,x)=>n+x[1],0);if(pairs[0][1]>=5&&pairs[0][1]/total>=.95)map[c]=pairs[0][0];}
  const score=m=>test.reduce((a,s)=>{const c=tvLearnCandidates_(s.ocrText,m);if(c.length===1){if(c[0]===s.date)a.correct++;else a.wrong++;}return a;},{correct:0,wrong:0});
  const old=tvLearnReadModel_(),baseline=score(old?.map||{}),candidate=score(map);
  if(candidate.correct<=baseline.correct||candidate.wrong>baseline.wrong)return {status:'no-improvement',baseline,candidate};
  const model={version:'ocr-'+new Date().toISOString(),trainedAt:new Date().toISOString(),map,validation:{size:test.length,baseline,candidate}};
  const lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    const existing=folder.getFilesByName('ocr-date-model.json');
    if(existing.hasNext()){const f=existing.next();f.makeCopy('ocr-date-model-backup-'+Date.now()+'.json',folder);f.setContent(JSON.stringify(model));}
    else folder.createFile('ocr-date-model.json',JSON.stringify(model),MimeType.PLAIN_TEXT);
  }finally{lock.releaseLock()}
  return {status:'published',validation:model.validation};
}
// Einmal manuell im autorisierten Apps-Script-Editor ausführen, nach Freigabe und Test.
function tvLearnInstallWeeklyTraining(){
  tvLearnFolder_();
  const triggers=ScriptApp.getProjectTriggers();
  for(const t of triggers)if(['tvLearnTrainOcr','tvLearnTrainAll'].includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('tvLearnTrainAll').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).inTimezone('Europe/Berlin').create();
}

function tvLearnCapabilities_(){tvLearnFolder_();return {version:2,learning:true,archive:true};}
function tvLearnArticleFolder_(id,create){
  if(typeof id!=='string'||!id||id.length>100||/^LOCAL-/.test(id))throw Error('Artikel-ID ungültig');
  const root=tvLearnFolder_(),name='article-'+tvLearnHash_(id),folders=root.getFoldersByName(name);
  if(folders.hasNext())return folders.next();
  return create?root.createFolder(name):null;
}
function tvLearnArchivePut_(raw){
  if(!raw||typeof raw.articleId!=='string'||typeof raw.image!=='string'||raw.image.length>2200000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(raw.image))throw Error('Ungültiges Archivfoto');
  const bytes=Utilities.base64Decode(raw.image.split(',')[1]);
  if(bytes.length<4||((bytes[0]+256)%256)!==255||((bytes[1]+256)%256)!==216)throw Error('Ungültiges JPEG');
  const role=['front','code','date','all','auto'].includes(raw.role)?raw.role:'all';
  const date=raw.confirmedDate?tvLearnDate_(String(raw.confirmedDate)):'';
  if(raw.confirmedDate&&!date)throw Error('Ungültiges Datum');
  const sample={image:raw.image,role,confirmedDate:date,ocrText:String(raw.ocrText||'').slice(0,12000)};
  const key=tvLearnHash_(JSON.stringify(sample)),lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    const folder=tvLearnArticleFolder_(raw.articleId,true),name=key+'.json';
    if(!folder.getFilesByName(name).hasNext())folder.createFile(name,JSON.stringify(sample),MimeType.PLAIN_TEXT);
    return {accepted:true,key};
  }finally{lock.releaseLock()}
}
function tvLearnArchiveList_(id){
  const folder=tvLearnArticleFolder_(id,false);if(!folder)return {keys:[]};
  const files=folder.getFiles(),keys=[];
  while(files.hasNext()){const n=files.next().getName();if(/^[0-9a-f]{64}\.json$/.test(n))keys.push(n.slice(0,64));if(keys.length>500)throw Error('Fotoarchiv benötigt Pagination');}
  return {keys};
}
function tvLearnArchiveGet_(id,key){
  if(typeof key!=='string'||!/^[0-9a-f]{64}$/.test(key))throw Error('Ungültiger Schlüssel');
  const folder=tvLearnArticleFolder_(id,false);if(!folder)throw Error('Archiv fehlt');
  const files=folder.getFilesByName(key+'.json');if(!files.hasNext())throw Error('Foto fehlt');
  return JSON.parse(files.next().getBlob().getDataAsString());
}

// Einmalig im autorisierten Apps-Script-Editor ausführen. Legt ausschließlich einen privaten Ordner an.
function tvLearnSetupPrivateFolder(){
  const props=PropertiesService.getScriptProperties();
  let id=props.getProperty('TV_LEARNING_FOLDER_ID');
  if(id){
    const existing=DriveApp.getFolderById(id);
    if(existing.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Eingetragener Lernordner ist nicht privat');
    return {ready:true,name:existing.getName(),reused:true};
  }
  const folder=DriveApp.createFolder('Team Vacha – KI-Lernspeicher und Fotoarchiv');
  if(folder.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Der neue Lernordner ist nicht privat');
  props.setProperty('TV_LEARNING_FOLDER_ID',folder.getId());
  return {ready:true,name:folder.getName(),reused:false};
}

// Die neuesten geprüften Listenpaare dienen Gemini als Textbeispiele; sie trainieren keine Modellgewichte.
function tvLearnListExamples_(){
  const files=tvLearnFolder_().getFiles(),rows=[];
  while(files.hasNext()){
    const f=files.next();if(!/^list-[0-9a-f]{64}\.json$/.test(f.getName()))continue;
    try{const s=JSON.parse(f.getBlob().getDataAsString());if(s.ocrText&&s.correctLabel)rows.push({time:f.getDateCreated().getTime(),ocrText:String(s.ocrText).slice(0,1500),correctLabel:String(s.correctLabel).slice(0,2000)});}catch(e){}
  }
  return rows.sort((a,b)=>b.time-a.time).slice(0,3).map(({ocrText,correctLabel})=>({ocrText,correctLabel}));
}


// Admin-geschütztes Löschen eines Fotos aus Produktbildern, Artikelarchiven und Lernbeispielen.
function tvLearnPhotoDelete_(raw){
  const image=raw&&raw.image;
  if(typeof image!=='string'||image.length>2200000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))throw Error('Ungültiges Foto');
  const folder=tvLearnFolder_(),removed={article:0,archive:0,product:0,mhd:0,category:0,list:0};
  const articleFolders=folder.getFolders();
  while(articleFolders.hasNext()){
    const sub=articleFolders.next();if(!/^article-[0-9a-f]{64}$/.test(sub.getName()))continue;
    const files=sub.getFiles();while(files.hasNext()){
      const file=files.next();if(!/^[0-9a-f]{64}\.json$/.test(file.getName()))continue;
      try{if(JSON.parse(file.getBlob().getDataAsString()).image===image){file.setTrashed(true);removed.archive++}}catch(e){}
    }
  }
  const learningFiles=folder.getFiles();let removedProduct=false;
  while(learningFiles.hasNext()){
    const file=learningFiles.next(),match=file.getName().match(/^(product|mhd|category|list)-[0-9a-f]{64}\.json$/);if(!match)continue;
    try{if(JSON.parse(file.getBlob().getDataAsString()).image===image){file.setTrashed(true);removed[match[1]]++;if(match[1]==='product')removedProduct=true}}catch(e){}
  }
  const props=PropertiesService.getScriptProperties(),all=props.getProperties(),fileIds=new Set();
  for(const [key,value] of Object.entries(all)){
    if(!/^FOTO_(?:VORHER_)?(?:\\d{8,14}|VA-\\d{6,}|IN-[a-f0-9-]{36})$/.test(key)||!value||value==='ONLINE')continue;
    try{const blob=DriveApp.getFileById(value).getBlob(),data='data:'+blob.getContentType()+';base64,'+Utilities.base64Encode(blob.getBytes());if(data===image){props.deleteProperty(key);fileIds.add(value);removed.article++}}catch(e){}
  }
  const remaining=props.getProperties();
  for(const id of fileIds)if(!Object.values(remaining).includes(id)){try{DriveApp.getFileById(id).setTrashed(true)}catch(e){}}
  if(removedProduct){
    const trained=tvLearnTrainProductText();
    if(trained.status!=='published'){
      const model={version:'product-text-empty-'+new Date().toISOString(),trainedAt:new Date().toISOString(),examples:0,products:0,validation:{checked:0,correct:0,accuracy:0},items:[]};
      const existing=folder.getFilesByName('product-text-model.json');
      if(existing.hasNext())existing.next().setContent(JSON.stringify(model));else folder.createFile('product-text-model.json',JSON.stringify(model),MimeType.PLAIN_TEXT);
    }
  }
  return {deleted:true,count:Object.values(removed).reduce((sum,value)=>sum+value,0),removed};
}
