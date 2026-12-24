// Synthetic WebView2 benchmark only. The native harness injects this after the app loads.
window.chrome.webview.addEventListener('message',event=>{
  // After measurement, capture the deep link and the source note in the sample window.
  if(event.data==='audit-dialog'){
    document.querySelector('[data-view="queue"]').click();return;
  }
  if(event.data==='audit-queue'){
    document.querySelector('[data-view="about"]').click();
    document.querySelector('.source-note').scrollIntoView({block:'center'});return;
  }
  if(event.data!=='audit-all')return;
  const click=key=>document.querySelector('[data-view="'+key+'"]').click();
  const search=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new Event('input'));};
  function measure(fn){
    const start=performance.now();
    fn();
    // Include synchronous layout, not network, paint or compositor scheduling.
    void document.body.offsetHeight;
    return +(performance.now()-start).toFixed(2);
  }
  function median(fn){
    measure(()=>fn(0));
    return Array.from({length:11},(_,i)=>measure(()=>fn(i+1))).sort((a,b)=>a-b)[5];
  }
  const queueMs=measure(()=>click('queue'));
  const mounted=document.querySelectorAll('#fullQueue details').length;
  const refreshMs=median(()=>click('queue'));
  const searchMs=median(i=>search('queueSearch',i%2?'Demo 4993':'Demo 4992'));
  $('queueResults').querySelector('button')?.click();
  const open=document.querySelector('#fullQueue details[open]');
  const found=!!open&&open.querySelector('summary').textContent.includes('4969');
  const groups=Number($('queueSummary').textContent.match(/\d+/g)?.[1]);
  const libraryMs=measure(()=>click('library'));
  const cards=document.querySelectorAll('#libraryGames .game').length;
  const queryMs=median(i=>search('search',i%2?'Demo 4993':'Demo 4992'));
  window.chrome.webview.postMessage('audit:'+JSON.stringify({groups,mounted,found,cards,queueMs,refreshMs,searchMs,libraryMs,queryMs}));
});
