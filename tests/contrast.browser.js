// Loaded only into the isolated synthetic test build by scripts/check-themes.cjs.
window.chrome.webview.addEventListener('message',event=>{
  const click=selector=>document.querySelector(selector)?.click();
  const view=name=>click('[data-view="'+name+'"]');
  const theme=key=>click('[data-theme-choice="'+key+'"]');
  if(event.data==='audit-dialog'){$('appearance').click();return;}
  if(event.data==='audit-queue'){
    $('themeDialog').close();theme('dark');view('queue');
    $('queueSearch').value='Demo 58';$('queueSearch').dispatchEvent(new Event('input'));return;
  }
  if(event.data!=='audit-all')return;
  const context=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  const colors=new Map();
  function luminance(value){
    if(colors.has(value))return colors.get(value);
    context.clearRect(0,0,1,1);context.fillStyle=value;context.fillRect(0,0,1,1);
    const bytes=context.getImageData(0,0,1,1).data;
    const l=Array.from(bytes.slice(0,3)).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
      .reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0);
    colors.set(value,l);return l;
  }
  function measure(key){
    let count=0,min=100;
    const failures=new Set(),overflow=[],about=[];
    function inspect(scope){
      for(const el of scope.querySelectorAll('*')){
        if(!el.getClientRects().length||el.closest('[disabled],.sr-only,[aria-hidden=true],select,progress'))continue;
        if(!Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()))continue;
        let bg=el;
        while(bg&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
        if(!bg)continue;
        const style=getComputedStyle(el),fg=luminance(style.color),back=luminance(getComputedStyle(bg).backgroundColor);
        const ratio=(Math.max(fg,back)+.05)/(Math.min(fg,back)+.05);
        if(el.closest('.about-grid'))about.push(+ratio.toFixed(2));
        if(ratio<4.5)failures.add((el.id||el.className||el.parentElement.className||el.localName)+' '+ratio.toFixed(2));
        min=Math.min(min,ratio);count++;
      }
    }
    for(const name of ['about','activity','insights','library','discover','accounts','queue']){
      view(name);inspect(document.body);
      if(document.documentElement.scrollWidth>window.innerWidth+1)overflow.push(name);
    }
    $('appearance').click();inspect($('themeDialog'));$('themeDialog').close();
    return {count,min:+min.toFixed(2),about,failures:[...failures],overflow};
  }
  const report={};
  for(const button of document.querySelectorAll('[data-theme-choice]')){
    const key=button.dataset.themeChoice;
    theme(key);
    if(key==='custom'){
      for(const color of ['#555555','#767676','#888888','#f3f3f3','#2a80a1']){
        $('surfacePicker').value=color;$('accentPicker').value=color;
        $('surfacePicker').dispatchEvent(new Event('input'));
        report['custom-'+color]=measure(key);
      }
    }
    report[key]=measure(key);
    if(key==='light'){
      $('compactMode').click();$('reduceMotion').click();
      report.compact=measure(key);
      $('compactMode').click();$('reduceMotion').click();
    }
  }
  $('themeReset').click();theme('light');
  for(const lang of ['de','en']){
    click('[data-language="'+lang+'"]');
    report[lang]=measure(lang);
  }
  click('[data-language="tr"]');
  window.chrome.webview.postMessage('audit:'+JSON.stringify(report));
  $('themeReset').click();theme('light');view('about');
});
