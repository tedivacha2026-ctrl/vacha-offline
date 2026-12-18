(function(){
  function openPage(page){
    if(typeof ready==='undefined'||!ready||typeof employeeSignedIn!=='function'||!employeeSignedIn()){
      var setup=document.getElementById('setup'),message=document.getElementById('message');
      if(setup)setup.open=true;
      if(message){message.textContent='Bitte zuerst anmelden.';message.className='warn';}
      return;
    }
    var active=document.activeElement;
    if(active&&typeof active.blur==='function')active.blur();
    var pages=['articles','articleIntake','bulk','mhd','mhdPrintPage','queue'];
    for(var i=0;i<pages.length;i++){
      var el=document.getElementById(pages[i]);if(el)el.hidden=pages[i]!==page;
    }
    var edit=document.getElementById('edit');if(edit)edit.hidden=true;
    try{localStorage.setItem('team-vacha-active-tab',page);}catch(ignore){}
    var target=document.getElementById(page);
    function scroll(){
      if(!target)return;
      var header=document.querySelector('header'),offset=header?header.offsetHeight:0;
      window.scrollTo(0,Math.max(0,target.getBoundingClientRect().top+(window.pageYOffset||0)-offset-8));
    }
    try{
      if(page==='bulk'&&typeof renderBulk==='function')renderBulk();
      else if(page==='articleIntake'&&typeof renderArticleIntake==='function')renderArticleIntake();
      else if(page==='articles'&&typeof render==='function')render();
    }catch(e){
      console.error('Tablet-Ansicht konnte nicht vollständig aktualisiert werden',e);
      var msg=document.getElementById('message');
      if(msg){msg.textContent='Ansicht konnte nicht vollständig aktualisiert werden: '+(e.message||e);msg.className='warn';}
    }
    setTimeout(scroll,40);
  }
  var routes={bulkOpen:'bulk',intakeOpen:'articleIntake',bulkClose:'articles',intakeBack:'articles'};
  document.addEventListener('click',function(e){
    var node=e.target;
    while(node&&node!==document){
      if(node.id&&routes[node.id]){e.preventDefault();e.stopPropagation();openPage(routes[node.id]);return;}
      node=node.parentNode;
    }
  },true);
})();
