import {language} from './i18n.js';
const $=id=>document.getElementById(id);
const l=(tr,en,de)=>language==='tr'?tr:language==='de'?de:en;
const post=message=>window.chrome?.webview?.postMessage(message);
const key='steam-hourforge-x.smart';
const text=(id,value)=>{if($(id))$(id).textContent=value;};
const hours=m=>(m/60).toLocaleString(language,{maximumFractionDigits:1})+' '+l('sa','h','Std.');
const local=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function buckets(days,period,now=new Date()){
  const month=period==='month',week=period==='week';
  return Array.from({length:month?12:7},(_,i)=>{
    const first=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
    if(month)first.setMonth(first.getMonth()+i-11,1);
    else first.setDate(first.getDate()+(week?(i-6)*7-(first.getDay()+6)%7:i-6));
    const next=new Date(first);
    if(month)next.setMonth(next.getMonth()+1);else next.setDate(next.getDate()+(week?7:1));
    const start=local(first),end=local(next);
    return {start,minutes:Object.entries(days).reduce((n,[d,r])=>n+(d>=start&&d<end?r.minutes:0),0)};
  });
}
export function setupSmart({current,request,escape,setView,needsSignIn,performanceMode}){
  const options={adaptive:true,battery:true,eco:false,sound:true,game:true,glass:false,motion:false,color:'#548aff',mini:'M',health:'H',insights:'I'};
  try{Object.assign(options,JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
  let playing=false,lang='',lastCount='',lastView='',lastSignature='',reportData=[],background=false;
  let high=false,onBattery=false,zero=null,trend=null;
  function tune(){
    const saving=(playing&&options.game)||(onBattery&&options.battery)||(high&&options.adaptive);
    performanceMode(!!saving);
    text('savingState',saving?l('Tasarruf etkin','Saving power','Sparmodus aktiv'):l('Normal hız','Normal speed','Normales Tempo'));
    if(trend)text('loadTrend',l('Sistem CPU','System CPU','System-CPU')+' '+trend.cpu+'% · '+l('Sunucu RAM','Server RAM','Server-RAM')+' '+trend.memory+' MiB'+(trend.warning?l(' · Son 30 dakikada sürekli artış.',' · Sustained growth over 30 minutes.',' · Anstieg über 30 Minuten.'):''));
  }
  let nextMeasure=0,nextCheck=0,version='',generation=0;
  const api=action=>request('/api/smart',{action});
  const failure=()=>l('İşlem tamamlanamadı','Action failed','Vorgang fehlgeschlagen');
  const loading=()=>l('Kontrol ediliyor…','Checking…','Wird geprüft…');
  function apply(){
    for(const name of ['eco','sound','glass'])post(name+':'+(options[name]?'on':'off'));
    document.body.classList.toggle('aurora',!!options.motion);
    document.body.style.setProperty('--glow',options.color);
    tune();
  }
  function save(){
    try{localStorage.setItem(key,JSON.stringify(options));}catch{}
    apply();
  }
  document.addEventListener('keydown',e=>{
    if(e.repeat||!e.altKey||!e.ctrlKey||e.shiftKey||e.metaKey||e.target.closest?.('input,select,textarea,[contenteditable]')||document.querySelector('dialog[open]'))return;
    for(const name of ['mini','health','insights'])if(e.code==='Key'+options[name]){
      e.preventDefault();
      if(name==='mini')$($('compact').hidden?'miniToggle':'expandApp').click();
      else{if(!$('compact').hidden)$('expandApp').click();setView(name);}
    }
  });
  function init(){
    lang=language;
    const toggle=(name,label)=>'<label><input type="checkbox" id="opt-'+name+'" '+(options[name]?'checked':'')+'>'+label+'</label>';
    const button=(id,label)=>'<button type="button" id="'+id+'">'+label+'</button>';
    const native=!!window.chrome?.webview;
    $('maintenance').innerHTML='<section class="smart"><h2>'+l('Sistem ve bakım','System & maintenance','System und Wartung')+'</h2><p id="accountCheck"></p>'+
      '<div class="smart-row">'+button('diagnose',l('Sorun gider','Run diagnostics','Diagnose'))+button('checkVersion',l('Güncellemeleri denetle','Check for updates','Updates prüfen'))+'<button id="installUpdate" hidden></button></div>'+
      '<p id="diagnosis" role="status"></p><p id="releaseStatus" role="status"></p>'+
      '<div class="smart-row"><span id="backupDay"></span>'+(native?button('backupDir',l('Yedekleri aç','Open backups','Sicherungen öffnen')):'')+'</div>'+
      (native?'<hr><div class="smart-row"><span id="diskUsage"></span><strong id="usage">'+loading()+'</strong>'+button('clearWeb',l('Web önbelleğini temizle','Clear web cache','Webcache leeren'))+'</div><p id="cacheState" role="status"></p>':'')+
      '<hr><div class="smart-grid">'+(native?toggle('zero','Zero UI · '+l('Windows ile tepside başlat','Start in tray with Windows','Mit Windows im Infobereich starten'))+toggle('adaptive',l('CPU yüküne uyum sağla','Adapt to CPU load','CPU-Last berücksichtigen'))+toggle('battery',l('Pilde tasarruf','Battery saver','Akkusparmodus'))+toggle('eco','Ultra Eco · '+l('X ile arayüzü kapat','Unload panel on close','Ansicht beim Schließen entladen'))+toggle('game',l('Oyun performansı','Game performance','Spielleistung'))+toggle('glass',l('Şeffaf mini panel','Translucent mini panel','Transparentes Minifenster'))+toggle('sound',l('Sesli Windows bildirimleri','Windows alerts with sound','Windows-Meldungen mit Ton')):'')+
      toggle('motion',l('Hareketli arka plan','Animated background','Animierter Hintergrund'))+'<label>'+l('Işık rengi','Glow colour','Lichtfarbe')+' <input type="color" id="glow"></label></div>'+
      (native?'<p><b id="savingState"></b> · <span id="loadTrend"></span></p><p>'+l('Zero UI için Hesaplar bölümünde Windows ile başlat seçeneğini aç. Web önbelleği 128 MiB üzerinde otomatik temizlenir.','Enable Start with Windows under Accounts for Zero UI. Web cache is cleared above 128 MiB.','Für Zero UI Autostart unter Konten aktivieren. Webcache wird über 128 MiB geleert.')+'</p>':'')+
      (native?'<p>'+l('Ultra Eco sırasında bildirimler durur. Ses kapalıyken bildirimler yalnızca panelde görünür.','Ultra Eco pauses alerts. Muted alerts appear only in the panel.','Ultra Eco pausiert Hinweise. Stumme Hinweise erscheinen nur im Panel.')+'</p>':'')+
      '<div class="smart-row"><strong>Ctrl + Alt</strong>'+['mini','health','insights'].map((name,i)=>'<label>'+['Mini',l('Sağlık','Health','Status'),l('Analiz','Insights','Analyse')][i]+' <select id="shortcut-'+name+'">'+[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'<option '+(c===options[name]?'selected':'')+'>'+c+'</option>').join('')+'</select></label>').join('')+'</div></section>';
    for(const name of ['mini','health','insights']){
      const el=$('shortcut-'+name);
      el.onchange=()=>{
        const other=['mini','health','insights'].find(k=>options[k]===el.value);
        if(other){options[other]=options[name];$('shortcut-'+other).value=options[name];}
        options[name]=el.value;save();
      };
    }
    if(native){
      const box=$('opt-zero');box.disabled=zero===null;box.checked=zero===true;
      box.onchange=()=>{box.disabled=true;post(box.checked?'zero:on':'zero:off');};
    }
    for(const name of ['adaptive','battery','eco','game','motion','glass','sound']){
      const el=$('opt-'+name);if(el)el.onchange=()=>{options[name]=el.checked;save();};
    }
    $('glow').value=options.color;$('glow').oninput=e=>{options.color=e.target.value;save();};
    if(native){
      $('clearWeb').onclick=()=>{text('cacheState',loading());post('cache');};
      $('backupDir').onclick=()=>post('backups');
    }
    $('diagnose').onclick=async()=>{
      text('diagnosis',loading());
      try{
        const r=await api('diagnose');
        const startup=$('windowsStart');
        text('diagnosis','Steam '+(r.steam?'✓':'✗')+' · '+l('Başlangıç','Startup','Autostart')+' '+(!native?'—':startup.disabled?'✗':startup.checked?'✓':l('kapalı','off','aus'))+' · '+l('Dosyalar ve bağımlılıklar','Files and dependencies','Dateien und Abhängigkeiten')+' '+(r.missing.join(', ')||'✓'));
      }catch{text('diagnosis',failure());}
    };
    $('checkVersion').onclick=()=>check('check');
    $('installUpdate').onclick=()=>{
      if(!version||$('shutdownApp').disabled)return;
      $('installUpdate').disabled=true;
      text('releaseStatus',l('İndiriliyor… Kurulum başladığında uygulama kapanacak.','Downloading… The app closes when Setup starts.','Download… Beim Setup wird die App geschlossen.'));
      post('update '+version);
    };
    $('reports').innerHTML='<details class="smart" id="deep"><summary>Steam Wrapped · '+l('Grafikler ve hesap karşılaştırması','Charts & account comparison','Diagramme und Kontovergleich')+'</summary>'+
      '<div class="smart-row"><select id="period" aria-label="'+l('Dönem','Period','Zeitraum')+'"><option value="day">'+l('Günlük','Daily','Täglich')+'</option><option value="week">'+l('Haftalık','Weekly','Wöchentlich')+'</option><option value="month">'+l('Aylık','Monthly','Monatlich')+'</option></select><select aria-label="'+l('Yıl','Year','Jahr')+'" id="year"></select>'+button('wrapped','Steam Wrapped ↓ PNG')+button('reloadStats','↻ '+l('Yenile','Refresh','Aktualisieren'))+'</div>'+
      '<p id="statsInfo"></p><div id="bars"></div><div id="compare"></div></details><div id="discovery"></div>';
    $('deep').ontoggle=()=>{if($('deep').open)load();};
    $('reloadStats').onclick=load;$('period').onchange=chart;$('year').onchange=chart;$('wrapped').onclick=wrapped;
    apply();
  }
  async function check(action){
    text('releaseStatus',loading());$('checkVersion').disabled=true;
    try{
      const r=await api(action);version=r.version;
      if($('backupDir'))$('backupDir').hidden=!r.standardPath;
      text('backupDay',l('Günlük yedek · son 7','Daily backup · last 7','Täglich · letzte 7')+' · '+(r.backup||'⚠'));
      text('releaseStatus',!r.checked?l('GitHub sürümü doğrulanamadı','Could not verify GitHub release','GitHub-Version nicht geprüft'):version?'GitHub · v'+version:l('Daha yeni sürüm yok','No newer version','Keine neuere Version'));
      $('installUpdate').hidden=!version||!window.chrome?.webview;
      text('installUpdate',l('Güncelle','Update','Aktualisieren')+' '+(version||''));
    }catch{text('releaseStatus',failure());}
    finally{$('checkVersion').disabled=false;}
  }
  const selected=()=>reportData.find(r=>r.name===current()?.name);
  async function load(){
    const id=++generation;
    $('wrapped').disabled=true;text('statsInfo',loading());text('compare','');text('bars','');
    try{
      const data=await api('stats');if(id!==generation)return;
      reportData=data;
      const year=new Date().getFullYear();
      $('year').innerHTML=[year,year-1,year-2].map(y=>'<option>'+y+'</option>').join('');
      $('compare').innerHTML='<table><thead><tr>'+[l('Hesap','Account','Konto'),l('Oyun','Games','Spiele'),l('Toplam','Total','Gesamt'),l('Taranan başarımlar','Checked achievements','Geprüfte Erfolge')].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+data.map(a=>'<tr><td>'+escape(a.label)+'</td><td>'+a.games+'</td><td>'+hours(a.minutes)+'</td><td>'+(a.totals[1]?a.totals.join('/'):'—')+'</td></tr>').join('')+'</tbody></table>';
      chart();
    }catch{text('statsInfo',failure());}
  }
  const yearDays=()=>Object.entries(selected()?.days||{}).filter(([day])=>day.startsWith($('year').value+'-'));
  function chart(){
    const data=selected();
    if(!data?.historyOK){text('statsInfo',failure());return;}
    const rows=buckets(data.days,$('period').value),max=Math.max(1,...rows.map(b=>b.minutes));
    $('bars').innerHTML=rows.map(b=>'<div title="'+b.start+' · '+b.minutes+' min"><small>'+hours(b.minutes)+'</small><i></i><small>'+b.start.slice(5)+'</small></div>').join('');
    rows.forEach((r,i)=>$('bars').children[i].querySelector('i').style.height=(90*r.minutes/max+2)+'px');
    $('wrapped').disabled=!yearDays().length;
    text('statsInfo',data.label+' · '+l('Grafik son dönemleri gösterir. Yıl seçimi PNG içindir. Yalnızca ölçülen oyun dakikaları toplanır.','Rolling chart. Year applies to PNG. Only measured game minutes count.','Laufendes Diagramm. Jahr gilt für PNG. Nur gemessene Spielminuten zählen.')+($('wrapped').disabled?l(' Bu yıl için veri yok.',' No data this year.',' Keine Jahresdaten.'):''));
  }
  function wrapped(){
    const rows=yearDays();if(!rows.length)return;
    const games=new Map();
    for(const [,d] of rows)for(const [id,m] of Object.entries(d.games))games.set(id,(games.get(id)||0)+m);
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=720;
    const c=canvas.getContext('2d'),bg=c.createLinearGradient(0,0,1200,720);
    bg.addColorStop(0,'#071322');bg.addColorStop(1,'#193e62');c.fillStyle=bg;c.fillRect(0,0,1200,720);
    const line=(v,y,size,color='#fff')=>{c.fillStyle=color;c.font='bold '+size+'px Segoe UI';c.fillText(v,70,y,1050);};
    line('STEAM HOURFORGE X    /    '+$('year').value,85,30,'#78e7ff');line('Steam Wrapped',187,84);
    line(rows.reduce((n,[,d])=>n+d.minutes,0)+' min    /    '+rows.length+' '+l('aktif gün','active days','aktive Tage'),280,54,'#78e7ff');
    [...games].sort((a,b)=>b[1]-a[1]).slice(0,3).forEach(([id,m],i)=>line('0'+(i+1)+'    '+hours(m)+'    '+(current().library.find(g=>String(g.appid)===id)?.name||'App '+id),385+i*80,42));
    line(l('Ölçülen oyun süreleri','Measured game time','Gemessene Spielzeiten'),655,26,'#acd6eb');
    canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Steam-Wrapped-'+$('year').value+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);});
  }
  function discovery(a){
    const manual=new Set(a.manualGames);
    const fresh=a.library.filter(g=>!manual.has(g.appid)&&g.playtimeKnown!==false&&!g.playtimeMinutes&&!a.libraryError);
    const near=a.library.map(g=>({...a.achievements?.[g.appid],name:g.name})).filter(g=>g.total>g.unlocked).sort((a,b)=>b.unlocked/b.total-a.unlocked/a.total);
    const list=(title,rows)=>'<details class="smart"><summary>'+title+' · '+rows.length+'</summary><ol>'+rows.slice(0,100).map(v=>'<li>'+escape(v)+'</li>').join('')+'</ol></details>';
    $('discovery').innerHTML=list(l('Hiç oynanmamış · lisanslı','Unplayed · licensed','Ungespielt · lizenziert'),fresh.map(g=>g.name))+list(l('Tamamlanmaya yakın · taranan','Closest to completion · scanned','Fast abgeschlossen · geprüft'),near.map(g=>g.unlocked+'/'+g.total+' · '+g.name));
    [fresh,near].forEach((rows,i)=>{
      if(rows.length<=100)return;
      const ol=$('discovery').querySelectorAll('ol')[i],next=document.createElement('button');
      next.type='button';next.textContent=l('Sonraki 100','Next 100','Nächste 100');
      let at=100;
      next.onclick=()=>{
        if(at>=rows.length)at=0;
        ol.start=at+1;ol.scrollTop=0;
        ol.innerHTML=rows.slice(at,at+100).map(g=>'<li>'+escape(i?g.unlocked+'/'+g.total+' · '+g.name:g.name)+'</li>').join('');
        at+=100;next.textContent=at>=rows.length?l('Başa dön','First page','Erste Seite'):l('Sonraki 100','Next 100','Nächste 100');
      };
      ol.after(next);
    });
  }
  return {
    receive(message){
      if(typeof message!=='string')return;
      if(message.startsWith('zero:')){
        const box=$('opt-zero');
        if(message==='zero:error')text('cacheState',failure());
        else zero=message==='zero:on';
        if(box){box.disabled=zero===null;box.checked=zero===true;}
      }
      if(message==='battery:on'||message==='battery:off'){onBattery=message==='battery:on';tune();}
      if(message.startsWith('LOAD:')){
        const [,busy,cpu,memory,warning]=message.split(':');
        high=busy==='1';trend={cpu,memory,warning:warning==='1'};tune();
      }
      if(message==='game:on'||message==='game:off'){playing=message==='game:on';tune();}
      if(message==='background'||message==='foreground'){
        background=message==='background';
        if(background){
          generation++;reportData=[];lastSignature='';lastView='';
          for(const id of ['compare','bars','discovery'])text(id,'');
          if($('wrapped'))$('wrapped').disabled=true;
        }
      }
      if(message.startsWith('resources:')){
        const [,ram,cpu,io]=message.split(':');
        text('usage',ram==='error'?failure():'RAM '+ram+' MiB · CPU '+cpu+'% · I/O '+io+' KiB/s');
      }
      if(message.startsWith('cache:'))text('cacheState',message==='cache:ok'?l('Önbellek temizlendi','Cache cleared','Cache geleert'):failure());
      if(message==='update:failed'){$('installUpdate').disabled=false;text('releaseStatus',failure());}
    },
    render(a,accounts,view,reachable){
      if(!lang||lang!==language){init();lastView='';lastSignature='';}
      const online=x=>reachable&&['online','farming','paused'].includes(x.status);
      const count=accounts.filter(online).length+'/'+accounts.length;
      if(count!==lastCount){post('status:'+count);lastCount=count;}
      if(view==='health'){
        const issues=accounts.filter(x=>!online(x)).map(x=>x.label+' · '+(needsSignIn(x)?l('Giriş gerekli','Sign in','Anmelden'):l('Bağlı değil','Disconnected','Getrennt')));
        text('accountCheck',count+' '+l('bağlı','connected','verbunden')+'   '+issues.join(' / '));
        const now=Date.now();
        if(!background&&now>=nextMeasure){post('resources');nextMeasure=now+5000;}
        if(lastView!==view||now>=nextCheck){void check('status');
          if(window.chrome?.webview)api('disk').then(r=>text('diskUsage',r.mb>=0?l('Veri','Data','Daten')+' · '+r.mb+' MiB':''),()=>{});
          nextCheck=now+60000;}
      }
      if(view==='insights'&&a?.library){
        const signature=JSON.stringify([a.name,a.libraryCheckedAt,a.library.length,a.achievements,a.libraryError]);
        if(lastSignature!==signature||lastView!==view){
          lastSignature=signature;discovery(a);
          if($('deep').open)void load();
        }
      }
      lastView=view;
    }
  };
}
