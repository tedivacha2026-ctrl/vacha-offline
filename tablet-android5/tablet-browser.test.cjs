const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert');
const {chromium}=require('playwright-core');
const root=path.join(__dirname,'app/src/main/assets');
const types={'.html':'text/html','.js':'application/javascript','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(req.url.split('?')[0]).replace(/^\//,'')||'index.html';
  if(name.includes('..')){res.writeHead(400);res.end();return}
  const file=path.join(root,name);
  fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(data);});
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
  try{
    const previews=await browser.newPage();
    await previews.goto('http://127.0.0.1:'+server.address().port);
    await previews.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!!db);
    async function setupPreviews(){
      await previews.evaluate(()=>{
        S.config.url='test';
        window.photoCalls=0;window.photoActive=0;window.photoPeak=0;
        const c=document.createElement('canvas');c.width=200;c.height=300;
        c.getContext('2d').fillRect(0,0,200,300);const image=c.toDataURL('image/jpeg');
        api=function(){window.photoCalls++;window.photoActive++;window.photoPeak=Math.max(window.photoPeak,window.photoActive);
          return new Promise(resolve=>setTimeout(()=>{window.photoActive--;resolve(image);},80));};
        const host=document.createElement('div');host.id='previewTest';host.style.cssText='position:fixed;top:0;left:0;z-index:10000;background:white';
        document.body.appendChild(host);
        for(let i=0;i<3;i++){const thumb=document.createElement('div');thumb.style.cssText='width:80px;height:60px';
          host.appendChild(thumb);tabletBindPhoto(thumb,{id:'preview-test-'+i,photoKey:'v1',name:'Test'});}
      });
    }
    await setupPreviews();
    await previews.waitForFunction(()=>document.querySelectorAll('#previewTest img').length===3);
    assert.equal(await previews.evaluate(()=>photoCalls),3);
    assert((await previews.evaluate(()=>photoPeak))>=2);
    await previews.waitForFunction(()=>new Promise(resolve=>{
      const req=indexedDB.open('team-vacha-thumbnails-1',1);
      req.onsuccess=()=>{const db=req.result,r=db.transaction('thumbs').objectStore('thumbs').count();
        r.onsuccess=()=>{resolve(r.result>=3);db.close();};r.onerror=()=>resolve(false);};req.onerror=()=>resolve(false);
    }));
    await previews.reload();
    await previews.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!!db);
    await setupPreviews();
    await previews.waitForFunction(()=>document.querySelectorAll('#previewTest img').length===3);
    assert.equal(await previews.evaluate(()=>photoCalls),0);
    await previews.close();
    const mhd=await browser.newPage();
    await mhd.addInitScript(()=>{
      delete Element.prototype.prepend;
      delete Element.prototype.replaceChildren;
      delete NodeList.prototype.forEach;
    });
    await mhd.route('https://script.google.com/**',r=>r.abort());
    await mhd.goto('http://127.0.0.1:'+server.address().port);
    await mhd.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!!db);
    await mhd.evaluate(async()=>{
      const state=empty(),id='1234567890123',now=new Date();
      const date=days=>new Date(now.getTime()+days*86400000).toISOString().slice(0,10);
      state.config={url:'https://script.google.com/macros/s/test/exec',code:'test',who:'Test'};
      state.articles=[{id,name:'Test Cola',price:2,quantity:500,unit:'ml'}];
      state.rows=[20,5,-2].map(n=>({id,date:date(n),active:true,status:'offen',version:1}));
      await persist(state);
    });
    await mhd.reload();
    await mhd.waitForFunction(()=>typeof ready!=='undefined'&&ready&&document.getElementById('mhdCountAll').textContent==='3');
    await mhd.evaluate(()=>tab('mhd'));
    for(const category of ['first','second','expired','all']){
      await mhd.evaluate(c=>selectMhdCategory(c),category);
      await mhd.waitForFunction(()=>document.querySelectorAll('#mrows .entry').length>0);
      assert.equal(await mhd.locator('#mrows .entry').count(),category==='all'?3:1);
    }
    assert(!(await mhd.locator('#message').textContent()).includes('Anzeige konnte nicht'));
    await mhd.evaluate(()=>tab('articles'));
    await mhd.locator('#bulkOpen').click();
    assert(await mhd.locator('#bulk').isVisible());
    await mhd.locator('#bulkClose').click();
    assert(await mhd.locator('#articles').isVisible());
    await mhd.locator('#intakeOpen').click();
    assert(await mhd.locator('#articleIntake').isVisible());
    await mhd.locator('#intakeBack').click();
    assert(await mhd.locator('#articles').isVisible());
    const decoded=await mhd.evaluate(async()=>{
      const canvas=document.createElement('canvas');
      JsBarcode(canvas,'4006381333931',{format:'EAN13',width:3,height:100,displayValue:false,margin:20});
      const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
      return tabletDecodeBarcodePhoto(new File([blob],'barcode.png',{type:'image/png'}));
    });
    assert.equal(decoded,'4006381333931');
    await mhd.waitForFunction(()=>!syncing);
    await mhd.evaluate(async()=>{
      sync=async()=>{};
      await update(n=>{
        const id='LOCAL-QUICK-TEST';
        n.articles.push({id,name:'Test Artikel',price:2,quantity:500,unit:'ml'});
        n.rows.push({id,date:n.rows[0].date,active:true,status:'offen',version:1});
      });
      tab('mhd');selectMhdCategory('first');
    });
    await mhd.locator('#mrows button').filter({hasText:'Barcode schnell hinzufügen'}).click();
    const scan=mhd.locator('#mrows input[aria-label="Barcode vom Handyscanner"]');
    await scan.fill('4006381333931');await scan.press('Enter');
    await mhd.locator('#mrows button').filter({hasText:'Barcode zuordnen'}).click();
    await mhd.waitForFunction(()=>S.queue.some(o=>o.type==='barcode'&&o.data.newId==='4006381333931'));
    assert(await mhd.locator('#mhd').isVisible());
    assert(await mhd.evaluate(()=>view().rows.some(r=>r.id==='4006381333931')));
    await mhd.close();
    for(const viewport of [{width:800,height:1280},{width:1280,height:800}]){
      const page=await browser.newPage({viewport,hasTouch:true});
      await page.goto('http://127.0.0.1:'+server.address().port);
      await page.waitForFunction(()=>typeof window.vachaOpenCrop==='function'&&typeof photoGalleryDraft!=='undefined'&&!!db);
      await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=400;c.height=300;
        c.getContext('2d').fillRect(0,0,400,300);
        photoGalleryDraft=[{data:c.toDataURL('image/jpeg'),role:'front',name:'test'}];
        window.vachaOpenCrop(0);
      });
      await page.waitForFunction(()=>parseFloat(document.getElementById('cropBox').style.width)>0);
      const rect=await page.locator('#cropImage').boundingBox();
      assert(rect&&rect.width>0&&rect.height>0);
      const session=await page.context().newCDPSession(page);
      const x=rect.x+rect.width*.2,y=rect.y+rect.height*.2;
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+rect.width*.8,y:rect.y+rect.height*.8}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.locator('#tabletEdge0').evaluate(el=>{el.value=30;el.dispatchEvent(new Event('input'))});
      await page.locator('#cropApply').click();
      await page.waitForFunction(()=>document.getElementById('cropModal').hidden);
      const dimensions=await page.evaluate(async()=>{
        const im=new Image();im.src=photoGalleryDraft[0].data;await tabletImageReady(im);return [im.naturalWidth,im.naturalHeight];
      });
      assert(dimensions[0]<400&&dimensions[1]<300);
      await page.evaluate(()=>{photoGalleryDraft=[];const b=document.getElementById('cameraSeriesOpen');b.disabled=false;b.click();});
      await page.locator('#tabletSeriesTake').waitFor();
      const jpeg=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=100;c.height=150;return c.toDataURL('image/jpeg').split(',')[1]});
      for(let i=0;i<2;i++){
        const pending=page.waitForEvent('filechooser');await page.locator('#tabletSeriesTake').click();
        const chooser=await pending;await chooser.setFiles({name:'photo.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')});
        await page.waitForFunction(n=>photoGalleryDraft.length===n&&!document.getElementById('tabletSeriesDone').disabled,i+1);
      }
      await page.locator('#tabletSeriesDone').click();
      assert.equal(await page.evaluate(()=>photoGalleryDraft.length),2);
      await page.close();
    }
    console.log('Tablet browser crop and repeated capture passed in both orientations');
  }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
