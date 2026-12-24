'use strict';
const qs=(s)=>document.querySelector(s);
const txt=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value??'';if(cls)n.className=cls;return n};
const anchor=(url,label)=>{const a=txt('a',label);a.href=url;a.rel='noopener noreferrer';a.target='_blank';return a};
const DATA={};
const COLORS={d1:'#146fbc',d2:'#b3570b',d3:'#7441b6',d4:'#a63868',d5:'#00807d'};
const label={a1:'备用：经集宁（首日）',a2:'备用：集宁至二连',a5:'备用：从多伦回京',a4:'备用：多伦止步'};
const field=['temperature_2m_min','temperature_2m_max','snowfall_sum','wind_gusts_10m_max','weather_code'];
let pick='all',map=null,drawn=null,first=true,liveWx=null;
const STORAGE='ev-winter-loop.checkpoints.v1';
const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
let local=Object.create(null),storageOK=true;
try{const saved=JSON.parse(window.localStorage.getItem(STORAGE)||'{}');if(saved&&typeof saved==='object')for(const [k,v] of Object.entries(saved)){if(/^d[1-5]-(?:start|p[1-5])$/.test(k)&&['visited','skipped'].includes(v))local[k]=v}}catch{storageOK=false}
const getState=id=>own(local,id)?local[id]:'pending';
function setCheckpointState(id,state){
 if(!DATA.plan?.days.some(d=>d.steps.some(s=>s.id===id))||!['pending','visited','skipped'].includes(state))return false;
 if(state==='pending')delete local[id];else local[id]=state;
 try{window.localStorage.setItem(STORAGE,JSON.stringify(local));storageOK=true}catch{storageOK=false}
 const open=new Set([...document.querySelectorAll('#legs .step[data-step-id] details[open]')].map(x=>x.closest('.step').dataset.stepId));
 renderSide();
 if(open.size)for(const elt of document.querySelectorAll('#legs .step[data-step-id] details'))elt.open=open.has(elt.closest('.step').dataset.stepId);
 drawMap(false);renderWx();window.evJourney?.updateState();
 return storageOK;
}
const stateName={pending:'待经过',visited:'已经过',skipped:'已跳过'};
const use=(s)=>qs(s).checked;
const rowDate=(d)=>d.slice(5).replace('-', '/');
const amap=(s)=>'https://uri.amap.com/search?keyword='+encodeURIComponent(s)+'&src=ev-trip&callnative=0';
const safe=(x)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function wxDesc(c){return c==null?'—':c===0?'晴':c<=3?'多云 / 阴':c<=48?'雾':(c>=71&&c<=77||c>=85&&c<=86)?'降雪':c>=95?'雷暴':c===56||c===57||c===66||c===67?'冻雨':c>=51&&c<=82?'有降水':'有天气变化'}
function json(path){return fetch(path,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error(path);return r.json()})}
function datesBetween(a,b){return Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000)}
function bjDate(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
const wxUnits={temperature_2m_min:'°C',temperature_2m_max:'°C',snowfall_sum:'cm',wind_gusts_10m_max:'km/h',weather_code:'wmo code'};
const wxDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const wxValue=(f,v)=>Number.isFinite(v)&&(f==='weather_code'?Number.isInteger(v)&&v>=0&&v<=99:f==='snowfall_sum'||f==='wind_gusts_10m_max'?v>=0:true)?v:null;
function weatherSnapshot(points,response,old,fetchedAt){
 const b=Array.isArray(response)?response:[response], result={};
 if(b.length!==points.length||!b.length)throw Error('weather point count');
 let modelDate;
 const dist=(p,q)=>Math.hypot(p[0]-q.latitude,(p[1]-q.longitude)*Math.cos(p[0]*Math.PI/180));
 points.forEach(([name,p],i)=>{
  const q=b[i], d=q?.daily, u=q?.daily_units, t=d?.time;
  if(!Number.isFinite(q?.latitude)||!Number.isFinite(q?.longitude)||dist(p,q)>.15||points.some(([,other],j)=>j!==i&&dist(other,q)<dist(p,q))||
   (q.location_id!==undefined&&q.location_id!==i)||q.timezone!=='Asia/Shanghai'||q.utc_offset_seconds!==28800||
   u?.time!=='iso8601'||field.some(f=>u?.[f]!==wxUnits[f]||!Array.isArray(d?.[f])||d[f].length!==t?.length)||
   !Array.isArray(t)||!t.length||t.some((v,j)=>!wxDate(v)||(j>0&&datesBetween(t[j-1],v)!==1)))throw Error('weather point/date/unit mismatch');
  if(modelDate===undefined)modelDate=t[0];
  if(modelDate!==t[0])throw Error('weather forecast start mismatch');
  const previous=old?.data?.[name]??{}, z={};
  const copyOld=k=>{
   const row=previous[k], stamp=row?._fetched_at??old?.fetched_at, first=row?._model_date??old?.model_date;
   if(wxDate(k)&&row&&field.some(f=>wxValue(f,row[f])!==null)&&Number.isFinite(Date.parse(stamp))&&wxDate(first))
    z[k]={...Object.fromEntries(field.map(f=>[f,wxValue(f,row[f])])),_fetched_at:stamp,_model_date:first};
  };
  Object.keys(previous).forEach(copyOld);
  t.forEach((k,j)=>{
   const row=Object.fromEntries(field.map(f=>[f,wxValue(f,d[f][j])]));
   if(field.some(f=>row[f]!==null))z[k]=row;
  });
  result[name]=z;
 });
 return {fetched_at:fetchedAt,model_date:modelDate,source_url:'https://open-meteo.com/en/docs',data:result};
}
function renderWx(){
 if(!DATA.plan)return;
 const current=liveWx??DATA.weather;
 qs('#wxstatus').textContent=current?.fetched_at?'模型数据取得时间（北京时间）：'+new Date(current.fetched_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+(liveWx?' · 本次页面实时读取':' · 已保存快照'):'逐日数据暂未取得；仅显示国家气候中心区域趋势。';
 if(window.evJourney?.renderWeather(current))return;
 const tab=txt('table');const head=txt('tr');['日期','节点','天气 / 最低—最高','降雪','阵风','参考级别'].forEach(s=>head.append(txt('th',s)));tab.append(head);
 const today=current?.model_date??bjDate();for(const d of DATA.plan.days.filter(x=>pick==='all'||pick===x.id)){
  for(const n of d.weather){const x=current?.data?.[n]?.[d.date], lead=datesBetween(x?._model_date??today,d.date);
   const range=x?.temperature_2m_min!=null&&x?.temperature_2m_max!=null?wxDesc(x.weather_code)+' · '+Math.round(x.temperature_2m_min)+' / '+Math.round(x.temperature_2m_max)+' °C':'—';
   const row=txt('tr');[rowDate(d.date),n,range,x?.snowfall_sum==null?'—':x.snowfall_sum.toFixed(1)+' cm',x?.wind_gusts_10m_max==null?'—':Math.round(x.wind_gusts_10m_max)+' km/h',(!x?'未覆盖':lead>=7?'远期趋势':lead<0?'此前预报':'近 7 天预报')+(x?._fetched_at?' · 旧快照 '+new Date(x._fetched_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'')].forEach((q,i)=>{row.append(txt('td',q,i===4&&x?.wind_gusts_10m_max>=50?'puff':null))});tab.append(row);
  }
 }qs('#wx').replaceChildren(tab);
}
async function refreshWeather(){
 const b=qs('#refresh');b.disabled=true;let old=b.textContent;b.textContent='读取中…';
 try{const entries=Object.entries(DATA.plan.weatherPoints);
  const url=new URL('https://api.open-meteo.com/v1/forecast');url.search=new URLSearchParams({latitude:entries.map(([,p])=>p[0]).join(','),longitude:entries.map(([,p])=>p[1]).join(','),timezone:'Asia/Shanghai',forecast_days:'16',daily:field.join(',')});
  const x=await json(url); liveWx=weatherSnapshot(entries,x,liveWx??DATA.weather,new Date().toISOString());renderWx();
 }catch{renderWx();qs('#wxstatus').textContent+=' · 实时刷新失败，保留已有数据。'}finally{b.disabled=false;b.textContent=old}
}
function selectedRoutes(){
 const src=DATA.geo.routes;
 return Object.entries(src).filter(([key,r])=>{
  if(!r.geo||!r.geo.coordinates?.length)return false;
  if(key.startsWith('a'))return use('#alt')&&(pick==='all'||pick==='d'+key.slice(1));
  return pick==='all'||key===pick;
 })
}
// The published path is copied at confirmation time; never infer traveled roads from today's plan.
function completedLines(progress,day){
 if(!Array.isArray(progress?.completed))return [];
 return progress.completed.flatMap(c=>{
  if(!c||!/^d[1-5]$/.test(c.day)||(day!=='all'&&day!==c.day))return [];
  const g=c.geo;
  if(!g||g.type!=='LineString'||!Array.isArray(g.coordinates)||g.coordinates.length<2||
   !g.coordinates.every(p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90))return [];
  return [{geo:g,approximate:c.approximate===true,label:typeof c.label==='string'?c.label:''}];
 });
}
function drawMap(force=true){
 const entries=selectedRoutes();const stations=DATA.plan.stations.filter(x=>pick==='all'||x.day===pick);
 const shown=use('#done')?completedLines(DATA.progress,pick):[];
 const day=DATA.plan.days.find(x=>x.id===pick);const nearby=new Map();
 if(!map){
  const f=qs('#fallback');f.hidden=false;f.replaceChildren();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 700 490');
  const all=[...entries.flatMap(([,x])=>x.geo.coordinates),...shown.flatMap(x=>x.geo.coordinates)];let xl=108,xh=119,yl=38,yh=46;
  if(all.length){xl=Math.min(...all.map(p=>p[0]))-.1;xh=Math.max(...all.map(p=>p[0]))+.1;yl=Math.min(...all.map(p=>p[1]))-.1;yh=Math.max(...all.map(p=>p[1]))+.1}
  const xy=([lon,lat])=>[26+(lon-xl)/(xh-xl)*648,27+(yh-lat)/(yh-yl)*436];const node=(type,attrs)=>{const z=document.createElementNS(svg.namespaceURI,type);for(const [k,v] of Object.entries(attrs))z.setAttribute(k,v);return z};
  for(const [k,r] of entries){const path=node('polyline',{points:r.geo.coordinates.map(xy).map(p=>p.join(',')).join(' '),fill:'none',stroke:COLORS[k]??'#454a50','stroke-width':4});if(k[0]==='a'||r.schematic)path.setAttribute('stroke-dasharray','5 5');svg.append(path)}
  for(const c of shown){
   const line=node('polyline',{points:c.geo.coordinates.map(xy).map(p=>p.join(',')).join(' '),fill:'none',stroke:'#078548','stroke-width':6});
   if(c.approximate)line.setAttribute('stroke-dasharray','7 5');
   const label=node('title',{});label.textContent=(c.approximate?'已完成走廊（位置示意）':'已确认走完')+(c.label?' · '+c.label:'');line.append(label);svg.append(line);
  }
  if(use('#chargers'))for(const name of new Set(stations.map(s=>s.near))){const p=DATA.plan.weatherPoints[name];if(!p)continue;const [x,y]=xy([p[1],p[0]]);if(x<0||y<0||x>700||y>490)continue;const c=node('circle',{cx:x,cy:y,r:4,fill:'#143a47',stroke:'white'});const t=node('text',{x:x+5,y:y+4,'font-size':11,fill:'#132e3b'});t.textContent=name;svg.append(c,t)}
  if(day)for(const [i,s] of day.steps.entries()){
   if(!s.position)continue;const [x,y]=xy([s.position[1],s.position[0]]),state=getState(s.id);
   const pin=node('g',{role:'button',tabindex:0,'aria-label':s.name+' '+stateName[state],'data-step-id':s.id,style:'cursor:pointer'});
   pin.append(node('circle',{cx:x,cy:y,r:13,fill:state==='visited'?'#078548':state==='skipped'?'#64748b':COLORS[day.id],stroke:'white','stroke-width':2}));
   const t=node('text',{x,y:y+4,'text-anchor':'middle','font-size':11,fill:'white','font-weight':'bold'});t.textContent=state==='visited'?'✓':state==='skipped'?'×':String(i+1);pin.append(t);
   const title=node('title',{});title.textContent=s.name+' · '+stateName[state];pin.append(title);
   const open=()=>window.evJourney?.openPoint(day,s);pin.addEventListener('click',open);pin.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});svg.append(pin);
  }
  f.append(svg);qs('#mapstatus').textContent='互动底图未加载；已显示当前筛选的线路示意。';return
 }
 drawn?.remove();drawn=L.featureGroup().addTo(map);
 const order=[...entries].sort((a,b)=>Number(a[0][0]==='d')-Number(b[0][0]==='d'));
 for(const [k,r] of order){const isAlt=k[0]==='a',day=DATA.plan.days.find(d=>d.id===k);
  for(const l of r.legs?.length?r.legs:[r]){if(!isAlt)L.geoJSON(l.geo,{interactive:false,style:{color:'#fff',opacity:.94,weight:10}}).addTo(drawn);const layer=L.geoJSON(l.geo,{style:{color:COLORS[k]??'#454a50',opacity:isAlt ? .85 : 1,weight:isAlt?5:6,lineJoin:'round',dashArray:isAlt||l.schematic?'9 7':null}});
  layer.bindTooltip(safe(day?.title??label[k]??'备用路线')+(l.schematic?' · 高速走廊示意':'')).addTo(drawn);if(day&&pick==='all')layer.on('click',()=>selectDay(day.id))}
 }
 for(const c of shown)L.geoJSON(c.geo,{style:{color:'#078548',weight:7,dashArray:c.approximate?'7 5':null}})
  .bindTooltip(safe((c.approximate?'已完成走廊（位置示意）':'已确认走完')+(c.label?' · '+c.label:''))).addTo(drawn);
 if(use('#chargers')){
  const groups={};for(const s of stations){const key=s.group??s.near;const a=groups[key]??[];a.push(s);groups[key]=a}
  for(const [n,ss] of Object.entries(groups)){
   const pos=ss.length===1&&ss[0].pin?ss[0].pin:DATA.plan.weatherPoints[ss[0].near];if(!pos)continue;const list=txt('div');list.append(txt('strong',n+' · 充电候选'),txt('p','地图为镇区/服务区参考位置，导航按站名核对。','small'));
   for(const s of ss){const p=txt('p');p.append(anchor(amap(s.q),s.name),document.createElement('br'),txt('small',s.status));list.append(p)}
   const same=day?.steps.find(s=>s.position?.[0]===pos[0]&&s.position?.[1]===pos[1]);if(same){nearby.set(same.id,list);continue}
   L.marker(pos,{icon:L.divIcon({className:'cluster-pin',html:'⚡',iconSize:[23,23]}),title:n+'充电候选',alt:n+'充电候选'}).bindPopup(list).addTo(drawn)
  }
 }
 if(day)for(const [i,s] of day.steps.entries()){
  if(!s.position)continue;
  const state=getState(s.id),content=txt('div');content.append(txt('strong',(i+1)+'. '+s.name),txt('p',s.action),txt('small',stateName[state]));
  content.append(document.createElement('br'),anchor(amap(s.query),'高德查看'));
  if(window.evJourney){const detail=txt('button','地点详情 · 打卡 / 日记','pin-detail');detail.type='button';detail.onclick=()=>window.evJourney.openPoint(day,s);content.append(detail);}
  const charging=nearby.get(s.id);if(charging){content.append(document.createElement('hr'),charging)}
  const pinName=s.name+(charging?' · 充电候选':'');
  const adjacent=txt('div',null,'nearby-pins');content.append(adjacent);
  const marker=L.marker(s.position,{icon:L.divIcon({className:'step-pin '+state,html:(state==='visited'?'✓':state==='skipped'?'×':String(i+1))+(charging?'<span class="charge-dot">⚡</span>':''),iconSize:[30,30],iconAnchor:[15,15]}),title:pinName,alt:pinName,zIndexOffset:500,riseOnHover:true})
   .bindTooltip(safe(s.name),{className:'way-label',direction:'right',offset:[10,0]}).bindPopup(content).addTo(drawn);
  marker.on('popupopen',()=>{
   adjacent.replaceChildren();const a=map.latLngToContainerPoint(s.position);
   const others=day.steps.filter(q=>q.id!==s.id&&q.position&&a.distanceTo(map.latLngToContainerPoint(q.position))<48);
   if(others.length&&window.evJourney){adjacent.append(txt('small','附近打卡点'));
    for(const q of others){const b=txt('button',q.name+' · '+stateName[getState(q.id)],'pin-detail adjacent-detail');b.type='button';b.onclick=()=>window.evJourney.openPoint(day,q);adjacent.append(b)}
   }
  });
 }
 if(force&&drawn.getLayers().length){map.invalidateSize();const b=drawn.getBounds();if(b.isValid())map.fitBounds(b,{padding:[29,29],maxZoom:10})}
 const count=entries.filter(([,r])=>r.schematic).length;qs('#mapstatus').textContent='⚡ 充电候选 · 深灰虚线为备用。'+(count?' 虚线主线仅示意计划走廊。':' 彩线是规划路径；仅供参考，实际导航为准。');
}
function counts(d){return d.steps.reduce((out,s)=>(out[getState(s.id)]++,out),{visited:0,skipped:0,pending:0})}
function updateCounts(d){updateCountsAfterMount(d,qs('#check-message'))}
function renderSteps(d,div){
 const header=txt('div',null,'itinerary-head'),expand=txt('button','展开全部');
 expand.onclick=()=>{const rows=[...div.querySelectorAll('.step details')],open=rows.some(r=>!r.open);for(const row of rows)row.open=open;expand.textContent=open?'收起全部':'展开全部'};
 header.append(txt('h3','途经点 · '+d.steps.length+' 站'),expand);div.append(header);
 const countsLine=txt('p',null,'small');countsLine.id='check-message';countsLine.setAttribute('aria-live','polite');div.append(countsLine);updateCountsAfterMount(d,countsLine);
 const list=txt('ol',null,'checklist');
 for(const [i,s] of d.steps.entries()){
  const li=txt('li',null,'step'),fold=txt('details'),sum=txt('summary'),badge=txt('span',null,'step-status');li.dataset.stepId=s.id;
  sum.append(txt('span',i+1,'step-index'),txt('span',s.name),badge,txt('small',s.phase+' · '+s.type+(s.optional?' · 可选':'')));
  fold.append(sum,txt('p',s.action),txt('p',s.detail,'small'));if(i===Math.max(0,d.steps.findIndex(x=>getState(x.id)==='pending')))fold.open=true;
  const ch=DATA.plan.stations.filter(x=>x.day===d.id&&(x.name===s.name||x.near===s.name)),ul=txt('ul',null,'charger-links');
  for(const x of ch){const k=txt('li');k.append(anchor(amap(x.q),x.name),txt('span',' · '+x.status,'small'));ul.append(k)}if(ch.length)fold.append(ul);
  const actions=txt('div',null,'step-actions'),cb=document.createElement('input');cb.type='checkbox';
  const lab=txt('label');lab.append(cb,document.createTextNode('已经过'));cb.setAttribute('aria-label',s.name+'：已经过');
  const skip=txt('button','跳过'),loc=txt('button','地图定位');loc.hidden=!map||!s.position;loc.className='locate';
  const paint=()=>{const k=getState(s.id);li.dataset.state=k;cb.checked=k==='visited';badge.textContent=stateName[k];skip.textContent=k==='skipped'?'撤销跳过':'跳过';skip.setAttribute('aria-label',skip.textContent+' '+s.name)};
  const change=k=>setCheckpointState(s.id,k);
  cb.onchange=()=>change(cb.checked?'visited':'pending');
  skip.onclick=()=>change(getState(s.id)==='skipped'?'pending':'skipped');
  loc.onclick=()=>{map.setView(s.position,Math.max(map.getZoom(),10));qs('#map').focus({preventScroll:true});qs('#mapframe').scrollIntoView({block:'nearest',behavior:'smooth'})};
  const diary=txt('button','日记 / 照片');diary.type='button';diary.className='diary-btn';diary.onclick=()=>window.evJourney?.openPoint(d,s);
  actions.append(lab,skip,loc,diary,anchor(amap(s.query),'高德查看'));li.append(fold,actions);paint();list.append(li);
 }
 div.append(list);
}
function updateCountsAfterMount(d,line){const c=counts(d);line.textContent='已经过 '+c.visited+' / 跳过 '+c.skipped+' / 待经过 '+c.pending+'。'+(storageOK?'仅保存在此浏览器，不上传。':'浏览器存储不可用，刷新后不保留。')}
const root=document.documentElement;
const isMapView=()=>root.classList.contains('map-view');
function mapURL(){
 const url=new URL(location.href);url.hash='';url.searchParams.set('view','map');
 if(pick==='all')url.searchParams.delete('day');else url.searchParams.set('day',pick);
 return url;
}
function syncURL(){
 const url=mapURL();qs('#standalone').href=url.href;
 if(!isMapView())url.searchParams.delete('view');
 try{if(location.search!==url.search)history.replaceState(history.state,'',url)}catch{}
}
function setupFullscreen(){
 const frame=qs('#mapframe'),button=qs('#fullscreen');
 const native=()=>document.fullscreenElement===frame||document.webkitFullscreenElement===frame;
 let wasNative=native(),savedY=window.scrollY;
 function resize(){
  requestAnimationFrame(()=>{if(map)map.invalidateSize({animate:false,pan:true});});
 }
 function show(on){
  if(on&&!isMapView())savedY=window.scrollY;
  root.classList.toggle('map-view',on);
  button.querySelector('span').textContent=on?'退出全屏':'全屏地图';
  button.setAttribute('aria-pressed',String(on));
  for(const el of document.querySelectorAll('header,#trip,#weather,#sources,.skip'))el.inert=on;
  syncURL();resize();
  if(!on)window.scrollTo(0,savedY);
 }
 function leave(){
  if(native()){
   const fn=document.exitFullscreen||document.webkitExitFullscreen;
   try{Promise.resolve(fn?.call(document)).catch(()=>show(false))}catch{show(false)}
  }
  show(false);
 }
 button.onclick=()=>{
  if(isMapView()||native()){leave();return}
  // Resize immediately. Embedded browsers can deny, ignore, or never settle requestFullscreen.
  show(true);
  const request=frame.requestFullscreen||frame.webkitRequestFullscreen;
  if(request)try{Promise.resolve(request.call(frame)).then(resize,resize)}catch{resize()}
 };
 function changed(){
  const active=native();
  if(active){wasNative=true;show(true)}
  else if(wasNative){wasNative=false;show(false)}
 }
 document.addEventListener('fullscreenchange',changed);
 document.addEventListener('webkitfullscreenchange',changed);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&isMapView()&&!native())leave()});
 window.addEventListener('resize',resize);
 window.visualViewport?.addEventListener('resize',resize);
 if(window.ResizeObserver)new ResizeObserver(resize).observe(qs('.map-stage'));
 show(isMapView());
}
function scrollToTrip(){
 if(window.matchMedia('(max-width:980px)').matches)qs('#trip').scrollIntoView({block:'start'});
}
function renderSide(){
 const d=DATA.plan.days.find(x=>x.id===pick);const div=qs('#legs');
 qs('#title').textContent=d?rowDate(d.date)+' · '+d.title:'线路与补电';
 div.replaceChildren();
 if(!d){for(const [i,a] of DATA.plan.days.entries()){
  const c=txt('div',null,'day-card'),n=counts(a),b=txt('button'),date=txt('span','D'+(i+1),'date-block'),copy=txt('span',null,'copy');
  date.append(txt('small',rowDate(a.date)));b.style.setProperty('--day',COLORS[a.id]);
  copy.append(txt('strong',a.title),txt('small',a.roads),txt('small',a.steps.length+' 站 · 已经过 '+n.visited+' · 跳过 '+n.skipped));
  b.append(date,copy,txt('span','›','arrow'));b.onclick=()=>{selectDay(a.id);scrollToTrip()};c.append(b);div.append(c);
 }}
 else {const r=DATA.geo.routes[d.id];div.append(txt('div',d.roads,'tag'),txt('p',d.note));if(r?.km&&!r.schematic)div.append(txt('p','地图路径约 '+Math.round(r.km)+' 公里，含选定停靠；以当日导航为准。','small'));renderSteps(d,div);const h=txt('h3','全部充电候选');const list=txt('ul',null,'stations');for(const s of DATA.plan.stations.filter(x=>x.day===d.id)){const l=txt('li');l.append(anchor(amap(s.q),s.name),txt('span',' · '+s.status,'small'));if(s.source)l.append(document.createTextNode(' '),anchor(s.source,'来源'));list.append(l)}const stations=txt('details',null,'info');stations.append(txt('summary',h.textContent+' · '+list.childElementCount),list);div.append(stations);
  const nav=txt('nav',null,'next-days');const idx=DATA.plan.days.indexOf(d);
  for(const [t,id] of [['← 上一天',DATA.plan.days[idx-1]?.id],['五天总览','all'],['下一天 →',DATA.plan.days[idx+1]?.id]]){
   if(!id)continue;const b=txt('button',t);b.onclick=()=>{selectDay(id);scrollToTrip()};nav.append(b)}
  div.append(nav);
 }
 const pc=qs('#progress');pc.replaceChildren();
 const p=DATA.progress?.completed??[];if(!p.length)pc.textContent=DATA.progress?.note??'尚无已确认完成的路段。';
 else for(const x of p){if(pick==='all'||pick===x.day)pc.append(txt('div',x.label))}
}
function selectDay(d){
 pick=d;root.style.setProperty('--day',COLORS[d]??'#113f49');
 for(const a of qs('#days').querySelectorAll('button'))a.setAttribute('aria-pressed',String(a.dataset.day===d));
 syncURL();drawMap();renderSide();renderWx();
 window.dispatchEvent(new CustomEvent('ev:day',{detail:{day:pick}}));
}
function ensureLeaflet(){
 if(map)return;
 if(window.L){try{qs('#map').hidden=false;qs('#fallback').hidden=true;map=L.map('map',{scrollWheelZoom:true,keyboard:true,zoomSnap:.5,zoomDelta:.5,wheelPxPerZoomLevel:80}).setView([41.9,114.5],6); const tile=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'});tile.addTo(map);tile.on('tileerror',()=>{qs('#mapstatus').textContent='底图瓦片暂未加载，线路和标记仍可操作。'});}catch{map=null;qs('#map').hidden=true;qs('#fallback').hidden=false}}
}
async function init(){
 const [plan,geo,progress]=await Promise.all([json('./plan.json'),json('./geometry.json'),json('./progress.json').catch(()=>null)]);Object.assign(DATA,{plan,geo,progress});
 const savedWeather=json('./weather.json').then(weather=>{DATA.weather=weather;if(!liveWx)renderWx()}).catch(()=>{});
 for(const [i,d] of [{id:'all',date:'',title:'全程'},...plan.days].entries()){const b=txt('button',i?'D'+i:'全程');if(i)b.append(txt('small',rowDate(d.date)));b.dataset.day=d.id;b.title=d.title;b.style.setProperty('--day',COLORS[d.id]??'#113f49');b.onclick=()=>selectDay(d.id);qs('#days').append(b)}
 const trend=qs('#trend');trend.append(anchor(plan.trend.url,plan.trend.source),document.createTextNode('：'+plan.trend.text));
 for(const s of plan.sources)qs('#sources').append(anchor(s.url,s.name));qs('#sources').append(anchor('https://www.openstreetmap.org/copyright','道路几何 © OpenStreetMap contributors'));
 for(const [i,d] of plan.days.entries()){const k=txt('span');const sw=txt('i',null,'sw');sw.style.background=COLORS[d.id];k.append(sw,document.createTextNode('D'+(i+1)+' '+rowDate(d.date)));qs('#legend').append(k)}
 for(const [c,n] of [['#454a50','备用路线（深灰虚线）'],['#078548','已走路段']]){const s=txt('span');const sw=txt('i',null,'sw');sw.style.background=c;s.append(sw,document.createTextNode(n));qs('#legend').append(s)}
 for(const sel of ['#alt','#chargers','#done'])qs(sel).onchange=()=>drawMap(false);
 qs('#fit').onclick=()=>drawMap(true);qs('#refresh').onclick=refreshWeather;
 ensureLeaflet();selectDay(plan.days.some(d=>d.id===pick)?pick:'all');void savedWeather.then(()=>refreshWeather());
}
const initialDay=new URLSearchParams(location.search).get('day');
if(/^d[1-5]$/.test(initialDay))pick=initialDay;
setupFullscreen();
window.addEventListener('ev:leaflet',()=>{if(DATA.plan&&!map){ensureLeaflet();drawMap();if(map)for(const b of document.querySelectorAll('.locate'))b.hidden=false}});
init().catch(()=>{qs('#mapstatus').textContent='行程数据暂时不可用，请刷新。';qs('#wxstatus').textContent='数据载入失败。'});
