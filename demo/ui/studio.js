import {language,t} from './i18n.js';
const $=id=>document.getElementById(id);
const L=(tr,en,de=en)=>language==='tr'?tr:language==='de'?de:en;
const post=s=>window.chrome?.webview?.postMessage(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';');
const hour=n=>(n/60).toFixed(1)+' h';
const btn=(id,title)=>'<button id="'+id+'" type="button">'+title+'</button>';
const row=s=>'<div class="xrow">'+s+'</div>';
const txt=(id,v)=>{if($(id))$(id).textContent=v;};
const box=(label,inner)=>'<section><h3>'+label+'</h3>'+inner+'</section>';
const opt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
const localDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const pick=(id,items)=>'<select id="'+id+'" aria-label="'+id+'">'+items.map((t,i)=>opt(i,t)).join('')+'</select>';
function download(file,data,type='application/json'){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=file;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const storage='hourforge.studio.4';
const palette=[['Aurora','#0c2032','#62eccf'],['Midnight OLED','#000000','#a3baff'],['Glass','#18273c','#8bdcff'],['Cyberpunk','#1c1234','#ff64d1'],['Crimson','#251119','#ff7890'],['Steam Blue','#112437','#6abbff'],['Arctic','#ecf4fb','#125989'],['Emerald','#0c241f','#5adbb2']];
const defaultMeta=()=>({rank:100,tag:'',color:'#6cd6ff',enabled:false,week:Array.from({length:7},()=>({from:540,to:1080})),lists:[]});
export function studio({request,current,accounts,selectAccount,setView,poll}){
  const dialog=$('studio'),pane=$('studioPane');
  const api=(action,data={})=>request('/api/studio',{action,...data});
  let profiles={},tab=0,seq=0,settings={},interval,locked=false,session='',pending=false;
  try{settings=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
  const pref=name=>Object.hasOwn(profiles,name)?profiles[name]:defaultMeta();
  const notice=v=>txt('studioMessage',v);
  const err=e=>notice('⚠ '+(e.message||'Error'));
  const click=(id,fn)=>{$(id).onclick=async e=>{
    if(pending)return;
    const button=e.currentTarget;
    try{pending=true;button.disabled=true;notice('');await fn(e);}
    catch(ex){err(ex);}finally{button.disabled=false;pending=false;}
  };};
  const save=()=>{localStorage.setItem(storage,JSON.stringify(settings));apply();};
  function apply(){
    const b=document.body;
    b.classList.toggle('anonymous',!!settings.private);
    b.classList.toggle('slimRail',!!settings.slim);
    b.classList.toggle('poster',!!settings.poster);
    b.classList.toggle('glassX',settings.skin===2);
    b.classList.toggle('auroraX',settings.skin===0);
    b.style.setProperty('--pace',(Number(settings.speed)||22)+'s');
    b.style.setProperty('--soft',(Number(settings.blur)||0)+'px');
    b.style.setProperty('--paper',/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(settings.wall)?'url("'+settings.wall+'")':'none');
    b.style.zoom=String((Number(settings.scale)||100)/100);
    if(settings.widget)post('widget:'+settings.widget);
    if(Array.isArray(settings.cards)){
      const group=$('stats');for(const id of settings.cards){const item=[...group.children].find(n=>n.dataset.order===id);if(item)group.append(item);}
    }
  }
  const cards=[...$('stats').children];
  cards.forEach((card,i)=>{
    card.dataset.order=String(i);card.draggable=true;
    card.ondragstart=e=>e.dataTransfer.setData('text/x-card',String(i));
    card.ondragover=e=>e.preventDefault();
    card.ondrop=e=>{const id=e.dataTransfer.getData('text/x-card');if(!id)return;
      const from=cards[Number(id)];if(!from||from===card)return;
      e.preventDefault();const parent=card.parentElement;
      const order=[...parent.children];if(order.indexOf(from)<order.indexOf(card))card.after(from);else card.before(from);
      settings.cards=[...parent.children].map(n=>n.dataset.order);save();};
  });
  apply();
  const tabs=()=>[L('Hesaplar','Accounts','Konten'),L('Takvim','Schedule','Zeitplan'),L('Oyunlar','Games','Spiele'),L('Analiz','Analytics','Analyse'),L('Görünüm','Appearance','Design'),L('Koruma','Protection','Schutz'),L('Telefon','Phone','Telefon'),L('Bakım','Maintenance','Wartung')];
  $('openStudio').onclick=()=>{if(!dialog.open)dialog.showModal();void show(0);};
  $('closeStudio').onclick=()=>dialog.close();
  dialog.onclose=()=>{seq++;clearInterval(interval);pane.replaceChildren();};
  async function show(i){
    clearInterval(interval);tab=i;const id=++seq;
    $('studioNav').innerHTML=tabs().map((title,j)=>'<button aria-pressed="'+(i===j)+'" data-tab="'+j+'">'+title+'</button>').join('');
    $('studioNav').onclick=e=>{if(e.target.dataset.tab&&!pending)void show(Number(e.target.dataset.tab));};
    notice('');pane.textContent='…';pane.scrollTop=0;
    try{
      if([0,1,2,5].includes(i)){
        const data=await api('profiles');if(seq!==id)return;
        profiles=data.profiles;locked=data.protected;
      }
      const a=current();
      if([1,2,3].includes(i)&&!a?.library){pane.textContent=L('Önce bir hesap seç.','Select an account first.','Zuerst Konto wählen.');return;}
      await [board,calendar,games,analytics,appearance,security,phone,maintenance][i](a,id);
    }catch(e){if(seq===id){pane.textContent='';err(e);}}
  }
  const saveProfile=async(name,meta)=>{await api('profile',{name,meta});profiles[name]=meta;};
  function board(){
    clearInterval(interval);
    const ordered=accounts().slice().sort((a,b)=>pref(a.name).rank-pref(b.name).rank);
    const info=()=>ordered.map(a=>accounts().find(x=>x.name===a.name)||a);
    pane.innerHTML=row('<select id="team">'+opt('',L('Tüm gruplar','All groups','Alle Gruppen'))+[...new Set(ordered.map(x=>pref(x.name).tag).filter(Boolean))].map(t=>opt(t,t)).join('')+'</select>'+btn('allIn',L('Bağlan','Connect','Verbinden'))+btn('allOut',L('Durdur','Stop','Stopp'))+btn('allRetry',L('Yeniden bağla','Reconnect','Neu verbinden')))+
      '<p>'+L('Grup işlemleri görünür hesapları etkiler. Kartları sürükleyerek sırala.','Group actions affect visible accounts. Drag cards to sort.')+'</p><div id="fleet"></div>';
    const visible=()=>info().filter(a=>!$('team').value||pref(a.name).tag===$('team').value);
    function draw(){
      $('fleet').innerHTML=visible().map(a=>{
        const i=ordered.findIndex(x=>x.name===a.name),m=pref(a.name);
        return '<section draggable="true" data-index="'+i+'">'+row('<img class="xavatar" src="'+esc(a.avatarUrl||'./avatar.svg')+'" alt=""><b class="identity">'+esc(a.label)+'</b><span id="state'+i+'"></span>')+
          row('<input type="color" id="color'+i+'" value="'+esc(m.color)+'"><input maxlength="32" id="tag'+i+'" placeholder="'+L('Grup','Group','Gruppe')+'" value="'+esc(m.tag)+'">'+btn('keep'+i,L('Kaydet','Save','Speichern'))+btn('switch'+i,L('Seç','Select','Wählen')))+'</section>';
      }).join('');
      for(const el of $('fleet').children){
        const i=Number(el.dataset.index),a=ordered[i];el.style.borderLeft='4px solid '+pref(a.name).color;
        click('switch'+i,async()=>{selectAccount(a.name);if(!current()?.library)await poll();notice('✓ '+a.label);});
        click('keep'+i,async()=>{await saveProfile(a.name,{...pref(a.name),tag:$('tag'+i).value.trim(),color:$('color'+i).value});board();notice('✓');});
        el.ondragstart=e=>e.dataTransfer.setData('text/x-fleet',String(i));el.ondragover=e=>e.preventDefault();
        el.ondrop=async e=>{e.preventDefault();const from=e.dataTransfer.getData('text/x-fleet');if(!from||!ordered[Number(from)]||pending)return;
          pending=true;try{ordered.splice(i,0,...ordered.splice(Number(from),1));
          for(const [rank,x] of ordered.entries())await saveProfile(x.name,{...pref(x.name),rank});draw();}catch(ex){err(ex);}finally{pending=false;}};
      }
      live();
    }
    function live(){info().forEach((a,i)=>txt('state'+i,(a.schedulePaused?'⏸ '+L('Takvim','Schedule'):'')+' · '+t('status.'+a.status)+' · '+a.gamesPlaying.length+' 🎮'+(a.sessionUntil&&a.sessionUntil<Date.now()+7*86400000?' · ⚠ '+new Date(a.sessionUntil).toLocaleDateString():'')));}
    $('team').onchange=draw;draw();interval=setInterval(live,3000);
    for(const [id,action] of [['allIn','start'],['allOut','stop'],['allRetry','retry']])click(id,async()=>{
      const list=visible();if(!list.length||!confirm($(id).textContent+' · '+list.length+'?'))return;
      const failed=[];
      const started=seq;
      for(const a of list){
        if(seq!==started||!dialog.open)return;
        try{
          if(a.samBusy||a.needsSignIn&&action!=='stop')throw Error();
          const control=action=>request('/api/control',{name:a.name,action});
          if(action==='retry'&&!['offline','error','skipped'].includes(a.status))await control('stop');
          if(seq!==started||!dialog.open)return;
          await control(action==='retry'?'start':action);
        }catch{failed.push(a.label);}
        if(action!=='stop')await new Promise(ok=>setTimeout(ok,1500));
      }
      if(seq!==started)return;
      await poll();live();notice(failed.length?'⚠ '+failed.join(', '):'✓');
    });
  }
  function calendar(a){
    const p=pref(a.name),fmt=n=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
    const time=s=>Number(s.slice(0,2))*60+Number(s.slice(-2));
    pane.innerHTML=box(esc(a.label),'<label><input id="weekly" type="checkbox" '+(p.enabled?'checked':'')+'> '+L('Haftalık program','Weekly schedule','Wochenplan')+'</label><p>'+L('Saatler bilgisayarın yerel saatidir. İşaretsiz günler kapalı. Aynı başlangıç ve bitiş tam gün, daha erken bitiş ertesi gündür. Elle duraklatma korunur.','Local time. Unchecked days are off. Equal times mean all day. An earlier end crosses midnight. Manual pauses stay active.')+'</p>'+
      p.week.map((s,i)=>row('<label><input type="checkbox" id="day'+i+'" '+(s?'checked':'')+'> '+new Date(2024,0,1+i).toLocaleDateString(language,{weekday:'long'})+'</label><input type="time" id="from'+i+'" value="'+fmt(s?.from??540)+'"> → <input type="time" id="to'+i+'" value="'+fmt(s?.to??1080)+'">')).join('')+
      row(btn('every',L('Pazartesiyi tüm günlere kopyala','Copy Monday to all days'))+btn('planSave',L('Takvimi kaydet','Save schedule','Plan speichern'))));
    click('every',()=>{for(let n=1;n<7;n++){for(const k of ['from','to'])$(k+n).value=$(k+'0').value;$('day'+n).checked=$('day0').checked;}});
    click('planSave',async()=>{
      const week=p.week.map((_,i)=>$('day'+i).checked?{from:time($('from'+i).value),to:time($('to'+i).value)}:null);
      if($('weekly').checked&&!week.some(Boolean))throw Error(L('Bir gün seçin','Pick a day'));
      await saveProfile(a.name,{...p,week,enabled:$('weekly').checked});await poll();notice('✓');
    });
  }
  function games(a){
    const m=pref(a.name),selected=new Set(),dupes=new Set(),names=new Map(),library=a.library;
    for(const g of library){const key=g.name.toLowerCase().trim();if(names.has(key)){dupes.add(names.get(key));dupes.add(g.appid);}names.set(key,g.appid);}
    const genres=[...new Set(library.map(g=>g.genre).filter(Boolean))];
    const cards=new Set((a.cardQueue||[]).map(g=>g.appid));
    pane.innerHTML=box(esc(a.label),row('<input id="gx" placeholder="Steam / App ID">'+pick('gf',[L('Tümü','All'),'< 2 h',L('Hedef','Goal'),L('Başarım','Achievements'),L('Kart','Cards'),L('Aynı ad','Same name')])+'<select id="gg">'+opt('',L('Tür','Genre'))+genres.map(g=>opt(g,genre(g))).join('')+'</select>'+btn('mark',L('Tümünü seç','Select all'))+btn('unmark',L('Temizle','Clear')))+
      row('<input id="collection" maxlength="40" placeholder="'+L('Koleksiyon','Collection')+'">'+btn('storeList',L('Listeyi kaydet','Save list'))+'<select id="lists">'+opt('',L('Favoriler','Favorites'))+m.lists.map((l,i)=>opt(i,l.title)).join('')+'</select>'+btn('forget',L('Sil','Delete')))+
      row(btn('ahead',L('Seçimi öne al','Move selection first'))+btn('sortGames',L('Hedef ve süreye göre sırala','Order by goal and playtime'))+btn('pins',L('Seçimi sabitle (≤32)','Pin selection (≤32)'))+'<strong id="marked"></strong>')+
      row('<input id="hoursX" type="number" min="0.1" max="1000000" step="0.1" placeholder="'+L('Hedef saat','Target hours')+'">'+btn('goalsX',L('Toplu hedef belirle','Set goals'))+btn('clearX',L('Hedefleri sil','Clear goals')))+
      '<div id="gameRows"></div>'+row(btn('backPage','‹')+btn('nextPage','›')));
    let page=0,filtered=[];
    function draw(){
      const q=$('gx').value.toLowerCase(),f=Number($('gf').value);
      filtered=library.filter(g=>(!$('gg').value||g.genre===$('gg').value)&&(g.name+' '+g.appid).toLowerCase().includes(q)&&[true,g.playtimeMinutes<120,!!a.hourGoals[g.appid],!!a.achievements[g.appid],cards.has(g.appid),dupes.has(g.appid)][f]);
      page=Math.max(0,Math.min(page,Math.ceil(filtered.length/50)-1));
      $('gameRows').innerHTML=filtered.slice(page*50,page*50+50).map(g=>'<label><input type="checkbox" value="'+g.appid+'" '+(selected.has(g.appid)?'checked':'')+'>'+esc(g.name)+' · '+hour(g.playtimeMinutes)+' · #'+g.appid+'</label>').join('');
      txt('marked',selected.size+' ✓ · '+filtered.length+' / '+library.length+' · '+(page+1));
    }
    $('gameRows').onchange=e=>{const c=e.target;c.checked?selected.add(+c.value):selected.delete(+c.value);draw();};
    for(const k of ['gx','gf','gg'])$(k).oninput=()=>{page=0;draw();};
    click('nextPage',()=>{page++;draw();});click('backPage',()=>{page--;draw();});
    click('mark',()=>{filtered.forEach(g=>selected.add(g.appid));draw();});click('unmark',()=>{selected.clear();draw();});
    const owned=new Set(library.map(g=>g.appid));
    $('lists').onchange=()=>{const l=m.lists[$('lists').value];if(l){selected.clear();l.ids.filter(id=>owned.has(id)).forEach(id=>selected.add(id));$('collection').value=l.title;draw();}};
    click('storeList',async()=>{const title=$('collection').value.trim();if(!title||!selected.size)throw Error(L('Başlık ve oyun seç','Choose title and games'));
      await saveProfile(a.name,{...m,lists:[...m.lists.filter(x=>x.title!==title),{title,ids:[...selected]}]});games(a);notice('✓');});
    click('forget',async()=>{if($('lists').value===''||!confirm('Delete?'))return;await saveProfile(a.name,{...m,lists:m.lists.filter((x,i)=>i!==+$('lists').value)});games(a);});
    for(const op of ['goalsX','clearX'])click(op,async()=>{
      const minutes=op==='clearX'?null:Math.round(Number($('hoursX').value)*60);
      if(!selected.size||(minutes!==null&&!(minutes>0&&minutes<=60000000)))throw Error(L('Seçimi ve saati kontrol et','Check selection and hours'));
      if(!confirm($(op).textContent+' · '+selected.size+' 🎮 ?'))return;
      await api('goals',{name:a.name,minutes,ids:[...selected]});await poll();games(current());notice('✓');
    });
    const remaining=g=>a.hourGoals[g.appid]>g.playtimeMinutes?a.hourGoals[g.appid]-g.playtimeMinutes:Infinity;
    for(const id of ['ahead','pins','sortGames'])click(id,async()=>{
      if(id==='pins'&&selected.size>32)throw Error('Max 32');
      if(id!=='sortGames'&&!selected.size)throw Error(L('Oyun seç','Choose games'));
      if(!confirm($(id).textContent+'?'))return;
      const changes=id==='pins'?{priorityGames:[...selected]}:{gameOrder:id==='ahead'?[...selected,...library.filter(g=>!selected.has(g.appid)).map(g=>g.appid)]:library.slice().sort((x,y)=>remaining(x)-remaining(y)||x.playtimeMinutes-y.playtimeMinutes).map(g=>g.appid)};
      await request('/api/preferences',{name:a.name,preferences:{label:a.label,priorityGames:a.priorityGames,rotationMinutes:a.rotationMinutes,...changes}});
      await poll();games(current());notice('✓');
    });draw();
  }
  function genre(id){return ({1:'Action',2:'Strategy',3:'RPG',4:'Casual',9:'Racing',18:'Sports',23:'Indie',25:'Adventure',28:'Simulation',29:'MMO',37:'Free to Play'})[id]||(id?'Steam #'+id:L('Bilinmiyor','Unknown'));}
  async function analytics(a,id){
    const [report,all]=await Promise.all([api('report',{name:a.name}),request('/api/smart',{action:'stats'})]);
    if(id!==seq)return;
    const days=all.find(x=>x.name===a.name)?.days||{},year=new Date().getFullYear(),now=new Date();
    const rows=Object.entries(days).sort(([x],[y])=>x.localeCompare(y));
    const months={},years={},genres={};
    for(const [date,r] of rows){for(const [dict,key] of [[months,date.slice(0,7)],[years,date.slice(0,4)]])dict[key]=(dict[key]||0)+r.minutes;}
    for(const g of a.library){const key=genre(g.genre);genres[key]=(genres[key]||0)+1;}
    let streak=0;const cursor=new Date();
    if(!days[localDate(cursor)])cursor.setDate(cursor.getDate()-1);
    while(days[localDate(cursor)]?.minutes){streak++;cursor.setDate(cursor.getDate()-1);}
    const top=a.library.slice().sort((a,b)=>b.playtimeMinutes-a.playtimeMinutes).slice(0,10);
    const bars=(pairs,unit=hour)=>pairs.map(([name,n])=>'<div class="bar"><span>'+esc(name)+'</span><meter min="0" max="'+Math.max(1,...pairs.map(x=>x[1]))+'" value="'+n+'"></meter><b>'+unit(n)+'</b></div>').join('')||'—';
    let heat='';
    for(let date=new Date(year,0,1,12);date<=now;date.setDate(date.getDate()+1)){
      const key=localDate(date),mins=days[key]?.minutes||0;
      heat+='<i title="'+key+' · '+mins+' min" class="v'+(mins>360?4:mins>120?3:mins>0?2:0)+'"></i>';
    }
    const total=key=>hour(report.spans.reduce((n,s)=>n+s[key],0)/60);
    pane.innerHTML=row('<b class="identity">'+esc(a.label)+'</b>'+btn('csv','CSV')+btn('excel','Excel XML')+btn('pdf','PDF')+'<label>Wrapped <input type="color" id="reportColor" value="#193e62"></label>'+btn('png','PNG'))+
      '<div id="printable">'+box(year+' · '+L('Aktivite','Activity')+' · '+streak+' '+L('gün','days'),'<div class="heat">'+heat+'</div><p>'+L('Algılanan yerel oyun','Detected local play')+' '+total('local')+' · HourForge '+total('app')+' · '+L('Gözlenen süreler, 15 sn örnekleme','Observed duration, 15 s sampling')+'</p>')+
      box('Top 10 · Steam',bars(top.map(g=>[g.name,g.playtimeMinutes])))+
      box(L('Yıl ve ay','Years & months'),bars(Object.entries(years))+bars(Object.entries(months).slice(-12)))+
      box(L('Tür dağılımı','Genres'),bars(Object.entries(genres),String))+
      box(L('Hesap yükü','Account load'),'<p>'+L('Kütüphane boyutu, etkin oyunlar ve son sıra yenilemesinde ölçülen işlemci süresi. Süreç belleği ortaktır.','Library payload, active titles and CPU time measured during the last queue refresh. Memory is shared.')+'</p>'+report.weights.map(x=>'<p class="identity">'+esc(x.label)+' · '+x.kb+' KiB · '+x.active+' 🎮 · '+(x.micros===undefined?'—':(x.micros/1000).toFixed(2)+' ms CPU')+'</p>').join(''))+
      box(L('Ortak oyunlar','Common games')+' · '+report.common.length,'<p>'+esc(report.common.slice(0,100).join(' · '))+'</p>')+
      box(L('Başarım ölçümleri ve kesintiler','Achievement checks & disconnects'),report.events.map(x=>'<p>'+esc(new Date(x.at).toLocaleString(language)+' · '+x.kind+' '+x.detail)+'</p>').join('')||'—')+'</div>';
    const table=[['Date','Minutes','Local seconds','HourForge seconds']];
    const spans=new Map(report.spans.map(r=>[r.day,r]));
    for(const date of [...new Set([...Object.keys(days),...spans.keys()])].sort())table.push([date,days[date]?.minutes||0,spans.get(date)?.local||0,spans.get(date)?.app||0]);
    click('csv',()=>download('HourForge.csv','\ufeff'+table.map(r=>r.join(',')).join('\r\n'),'text/csv'));
    click('excel',()=>download('HourForge.xml','<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Activity"><Table>'+table.map(r=>'<Row>'+r.map(x=>'<Cell><Data ss:Type="'+(typeof x==='number'?'Number':'String')+'">'+esc(x)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet></Workbook>','application/xml'));
    click('pdf',()=>{if(window.chrome?.webview)post('print');else window.print();});
    click('png',()=>{
      const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1120;const ctx=canvas.getContext('2d');
      const bg=ctx.createLinearGradient(0,0,1080,1120);bg.addColorStop(0,'#081323');bg.addColorStop(1,$('reportColor').value);ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1120);
      const line=(s,y,size)=>{ctx.font='bold '+size+'px Segoe UI';ctx.fillStyle='white';ctx.shadowBlur=8;ctx.shadowColor='#000';ctx.fillText(s,64,y,940);};
      line('STEAM HOURFORGE X   /   '+year,88,32);line('Steam Wrapped',192,84);line(hour(years[year]||0)+'  ·  '+streak+' '+L('gün serisi','day streak'),278,46);
      line('TOP 10   /   '+L('Tüm zamanlar','All time'),372,28);top.forEach((g,i)=>line((i+1)+'   '+hour(g.playtimeMinutes)+'     '+g.name,446+i*64,33));
      canvas.toBlob(blob=>download('Wrapped-'+year+'.png',blob,'image/png'));
    });
  }
  function appearance(){
    pane.innerHTML=box(L('Renk ve görünüm','Colour & layout'),row(palette.map(([name],i)=>btn('skin'+i,name)).join(''))+
      row(['slim','poster','private'].map((k,i)=>'<label><input type="checkbox" id="'+k+'" '+(settings[k]?'checked':'')+'>'+[L('Dar menü','Slim menu'),L('Dikey kapaklar','Portrait covers'),L('Gizlilik','Privacy')][i]+'</label>').join(''))+
      row([['blur',0,25,0],['speed',6,60,22],['scale',80,120,100]].map(([k,min,max,v],i)=>'<label>'+[L('Bulanıklık','Blur'),L('Animasyon sn','Motion seconds'),L('Ölçek %','Scale %')][i]+'<input type="range" id="'+k+'" min="'+min+'" max="'+max+'" value="'+(Number(settings[k])||v)+'"></label>').join(''))+
      row('<input type="file" id="wall" accept="image/png,image/jpeg,image/webp">'+btn('clearWall',L('Arka planı kaldır','Remove background')))+
      row(btn('themeOut',L('Temayı aktar','Export theme'))+'<input type="file" id="themeIn" accept=".json">'+btn('resetX',L('Sıfırla','Reset')))+
      '<p>'+L('Ana ekranda istatistik kartlarını sürükle. Varsayılan temalar palet menüsünde.','Drag dashboard statistics to reorder. Original themes remain in Appearance.')+'</p>');
    function skin(i){const p=palette[i];if(!p)return;$('surfacePicker').value=p[1];$('accentPicker').value=p[2];$('surfacePicker').oninput();settings.skin=i;save();}
    palette.forEach((p,i)=>click('skin'+i,()=>skin(i)));
    for(const k of ['slim','poster','private','blur','speed','scale'])$(k).oninput=e=>{settings[k]=e.target.type==='checkbox'?e.target.checked:+e.target.value;save();};
    $('wall').onchange=e=>{
      const file=e.target.files[0];if(!file||file.size>2000000){notice('Max 2 MB');return;}
      const reader=new FileReader();reader.onload=()=>{settings.wall=reader.result;try{save();}catch(ex){err(ex);}};reader.readAsDataURL(file);
    };
    click('clearWall',()=>{delete settings.wall;save();});
    click('resetX',()=>{settings={};save();$('themeReset').click();appearance();});
    click('themeOut',()=>download('HourForge-theme.json',JSON.stringify({format:'theme-1',skin:settings.skin,accent:$('accentPicker').value,surface:$('surfacePicker').value,blur:settings.blur,scale:settings.scale,speed:settings.speed,wall:settings.wall})));
    $('themeIn').onchange=async e=>{try{
      const file=e.target.files[0];if(!file||file.size>3000000)throw Error('Max 3 MB');
      const t=JSON.parse(await file.text());if(t.format!=='theme-1'||![t.accent,t.surface].every(c=>/^#[a-fA-F0-9]{6}$/.test(c)))throw Error('Invalid theme');
      for(const [k,min,max] of [['scale',80,120],['blur',0,25],['speed',6,60]])if(Number.isInteger(t[k])&&t[k]>=min&&t[k]<=max)settings[k]=t[k];
      settings.wall=typeof t.wall==='string'?t.wall:'';settings.skin=t.skin;
      $('accentPicker').value=t.accent;$('surfacePicker').value=t.surface;$('surfacePicker').oninput();save();appearance();
    }catch(ex){err(ex);}};
  }
  function security(){
    pane.innerHTML=box('PIN · '+(locked?'ON':'OFF'),'<p>'+L('Panel kilidi. 6–12 rakam. Verileri şifrelemez. Gizlenince telefon erişimi de kapanır.','Panel lock. 6–12 digits. Does not encrypt local data. Hiding also stops remote access.')+'</p>'+
      row('<input id="setPin" type="password" maxlength="12" inputmode="numeric" autocomplete="new-password" placeholder="PIN"><input type="password" id="checkPin" autocomplete="new-password" placeholder="PIN ×2" maxlength="12">'+btn('pinWrite',L('Kaydet','Save'))+(locked?btn('pinClear',L('Kaldır','Remove'))+btn('pinLock',L('Kilitle','Lock')):'')))+
      box(L('Taşıma sihirbazı','Transfer wizard'),'<p>'+L('Ayarlar, koleksiyonlar ve ölçülen oyun dakikaları. Kişisel dosyayı paylaşma. Oturumlar dahil değildir. Geri yüklemeden önce bağlantıları kes. Yeni bilgisayarda tekrar giriş yap.','Settings, lists and measured minutes. Private file. Sessions excluded. Disconnect before importing and sign in on the new machine.')+'</p>'+
      row(btn('moveOut',L('Yedekle','Export'))+'<input id="moveIn" type="file" accept=".json">')+'<div id="previewMove"></div>')+
      box(L('Oturumlar','Sessions'),accounts().map(a=>row('<span class="identity">'+esc(a.label)+'</span> · '+esc(t("status."+a.status))+' · '+(a.needsSignIn?L('Giriş gerekli','Sign in'):a.sessionUntil?new Date(a.sessionUntil).toLocaleDateString():'—'))).join(''));
    click('pinWrite',async()=>{const pin=$('setPin').value;if(!/^\d{6,12}$/.test(pin)||pin!==$('checkPin').value)throw Error('PIN ×2 · 6–12');await api('pin',{pin});lock();});
    if(locked){click('pinClear',async()=>{if(confirm('PIN OFF?')){await api('pin',{pin:''});session='';await show(5);}});click('pinLock',async()=>{await api('lock');lock();});}
    click('moveOut',async()=>download('HourForge-move.json',JSON.stringify(await api('move'))));
    $('moveIn').onchange=async e=>{
      txt('previewMove','');
      try{
        const source=e.target.files[0];if(!source||source.size>15*1048576)throw Error('Max 15 MiB');
        const file=JSON.parse(await source.text()),preview=await api('preview',{file});
        $('previewMove').innerHTML=preview.accounts.map(x=>'<p>'+esc(x.label)+' · '+x.games+' 🎮 · '+x.goals+' 🎯</p>').join('')+btn('confirmMove',L('Onayla ve aktar','Confirm import'));
        click('confirmMove',async()=>{await api('import',{file,confirmed:true});await poll();txt('previewMove','✓ '+L('Hesaplardan giriş yap.','Sign in from Accounts.'));});
      }catch(ex){err(ex);}
    };
  }
  async function phone(_,id){
    pane.innerHTML=box('Wi-Fi · HTTPS', '<p>'+L('Yalnızca güvenilir ağda kullan. Telefonda sertifika parmak izini doğrula. QR 2 dakika, onaylı cihaz 8 saat geçerli. Telefon tüm hesapları duraklatabilir.','Trusted networks only. Verify the certificate fingerprint on the phone. QR expires in 2 minutes, devices in 8 hours. Phones can pause all accounts.')+'</p>'+
      row(btn('pair','QR +')+btn('unpair',L('Erişimi kapat','Disable access')))+'<div id="devices"></div>');
    let last='';
    let requestId=0;
    const update=async(action='phone-state',params={})=>{
      const ticket=++requestId;
      const r=await api(action,params);if(ticket!==requestId||id!==seq||last===JSON.stringify(r))return;last=JSON.stringify(r);
      $('devices').innerHTML=(r.enabled?'<p>SHA-256 · '+esc(r.fingerprint)+'</p>':'OFF')+(r.qr?'<img alt="QR" src="'+esc(r.qr)+'">':'')+(r.pending?row('<b>'+r.pending+'</b>'+btn('accept',L('Kod eşleşiyor, onayla','Codes match, approve'))):'')+r.devices.map(c=>row(c+btn('revoke'+c,'×'))).join('');
      if(r.pending)click('accept',()=>update('phone-approve',{code:r.pending}));
      for(const c of r.devices)click('revoke'+c,()=>update('phone-revoke',{code:c}));
    };
    click('pair',()=>update('phone-on'));click('unpair',()=>update('phone-off'));await update();
    if(seq===id)interval=setInterval(()=>{if(!pending&&!document.hidden)void update().catch(err);},3500);
  }
  function maintenance(){
    pane.innerHTML=box('Windows',row('Mini '+pick('sizeX',['S','M','L'])+L('Giriş gecikmesi','Login delay')+pick('delayX',['0','15 s','30 s','60 s','120 s'])+btn('systemSave',L('Kaydet','Save')))+
      row(btn('contextOn',L('Sağ tık menüsü +','Context menu +'))+btn('contextOff',L('Menüyü kaldır','Remove menu')))+
      row(btn('audit',L('Denetle','Run checks'))+btn('repair',L('Kurulumu onar','Repair'))+btn('rollback',L('Önceki sürüm','Previous version')))+
      '<p>'+L('Onarım ve geri dönüş için bu bilgisayardaki doğrulanmış paketi kullan. Önce yedek al.','Use a verified local installer for repair or rollback. Back up first.')+'</p><div id="resultX"></div>');
    $('sizeX').value=String(['S','M','L'].indexOf(settings.widget||'M'));$('delayX').value=String(settings.delay||0);
    click('systemSave',()=>{settings.widget=['S','M','L'][+$('sizeX').value];settings.delay=+$('delayX').value;save();post('delay:'+[0,15,30,60,120][settings.delay]);notice('✓');});
    click('contextOn',()=>post('context:on'));click('contextOff',()=>post('context:off'));
    for(const op of ['repair','rollback'])click(op,async()=>{await api('point');post(op);});
    click('audit',async()=>{const r=await api('audit');r.webview=!!window.chrome?.webview;
      $('resultX').innerHTML='<pre>'+esc(JSON.stringify(r,null,2))+'</pre>'+btn('logOut','JSON ↓');
      click('logOut',()=>download('HourForge-check.json',JSON.stringify(r,null,2)));});
  }
  function lock(){
    if($('pinGate').open)return;
    session='';clearInterval(interval);seq++;
    for(const d of document.querySelectorAll('dialog[open]'))if(d.id!=='pinGate')d.close();
    if(!$('pinGate').open)$('pinGate').showModal();
    document.body.classList.add('locked');$('unlockPin').focus();
    post('ready');
  }
  $('pinGate').oncancel=e=>e.preventDefault();
  $('pinForm').onsubmit=async e=>{
    e.preventDefault();const pin=$('unlockPin').value;$('unlockPin').value='';
    try{const r=await request('/api/unlock',{pin});session=r.key;$('pinGate').close();document.body.classList.remove('locked');txt('pinHint','');await poll();}
    catch{txt('pinHint',L('PIN hatalı. 3 saniye bekle.','Incorrect PIN. Wait 3 seconds.'));}
  };
  return {lock,headers:()=>session?{'X-HourForge-Panel':session}:{},receive(msg){
    if(msg==='locked')lock();
    if(typeof msg==='string'&&msg.startsWith('system:'))notice(msg.slice(7));
  }};
}
