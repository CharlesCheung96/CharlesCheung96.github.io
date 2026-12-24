'use strict';
(() => {
  // Only local browser state: never send notes, images, visited IDs or location to a server.
  const S='http://www.w3.org/2000/svg';
  const DB='ev-winter-loop.journal.v1', STORE='points', MAX_PHOTOS=8;
  const alias={'d2-p2':'镶黄旗'};
  const weatherKey=s=>alias[s.id]||s.name;
  let metric='temperature',dbPromise,selected=null,record=null,busy=false,dirty=false,opened=0,photoURLs=[];
  const num=v=>typeof v==='number'&&Number.isFinite(v);
  const el=(tag,t,cls)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;if(cls)e.className=cls;return e};
  const btn=(t,handler,cls)=>{const b=el('button',t,cls);b.type='button';b.onclick=handler;return b};
  const dialog=()=>document.querySelector('#checkpoint-dialog');
  const content=()=>document.querySelector('#checkpoint-content');
  const curr=()=>liveWx??DATA.weather;
  const readWx=(d,s)=>curr()?.data?.[weatherKey(s)]?.[d.date];
  const showValue=(v,suffix)=>num(v)?(Math.round(v*10)/10)+suffix:'未覆盖';
  const rowSource=(d,row)=>{if(!row)return '暂无该日数据';const w=curr(),lead=datesBetween(row._model_date??w?.model_date??bjDate(),d.date),stamp=row._fetched_at??w?.fetched_at;return (lead<0?'此前预报':lead>=7?'远期趋势':'近 7 天预报')+(stamp?' · 数据时点 '+new Date(stamp).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'')+(row._fetched_at?'（保留旧快照）':'')};
  function svg(tag,attrs={},value){const n=document.createElementNS(S,tag);for(const [key,v] of Object.entries(attrs))n.setAttribute(key,String(v));if(value!=null)n.textContent=value;return n}
  const specs={
    temperature:{label:'气温',series:[['temperature_2m_max','#ad5a13','最高'],['temperature_2m_min','#176ea2','最低']],suffix:'°C'},
    wind:{label:'阵风',series:[['wind_gusts_10m_max','#6557b5','日最大阵风']],suffix:'km/h'},
    snow:{label:'降雪',series:[['snowfall_sum','#176ea2','日降雪量']],suffix:'cm'}
  };
  // One route-wide plot, one shared scale, fixed left axis and scrollable route points.
  const STEP=88,H=208,TOP=40,BOTTOM=28,AXIS=43;
  let lastPick=null;
  function seriesScale(rows){
    const spec=specs[metric],values=rows.flatMap(r=>spec.series.map(([k])=>r.wx?.[k]).filter(num));
    let lo=values.length?Math.min(...values):0,hi=values.length?Math.max(...values):1;
    if(metric!=='temperature')lo=Math.min(lo,0);
    const interval=metric==='snow'?Math.max(.5,Math.ceil((hi-lo)/4*2)/2):Math.max(metric==='wind'?5:2,Math.ceil((hi-lo)/4/2)*2);
    lo=Math.floor(lo/interval)*interval;hi=Math.ceil(hi/interval)*interval;if(hi<=lo)hi=lo+interval;
    return {lo,hi,interval};
  }
  const px=i=>(i+.5)*STEP;
  function plot(rows,days){
    const spec=specs[metric],W=rows.length*STEP,{lo,hi,interval}=seriesScale(rows),py=v=>TOP+(hi-v)/(hi-lo)*(H-TOP-BOTTOM);
    const axis=svg('svg',{viewBox:'0 0 '+AXIS+' '+H,class:'wx-axis','aria-hidden':true,width:AXIS,height:H});
    const chart=svg('svg',{viewBox:'0 0 '+W+' '+H,class:'wx-chart',width:W,height:H,role:'group','aria-label':'全程共享纵轴 · '+spec.label+'沿途图'});
    axis.append(svg('text',{x:AXIS-7,y:24,'font-size':12,'text-anchor':'end',fill:'#526970','font-weight':600},spec.suffix));
    days.forEach(({d,start,count},i)=>{
      const x=start*STEP;
      chart.append(svg('rect',{x,y:0,width:count*STEP,height:H,fill:i%2?'#f3f7f6':'#ffffff'}));
      chart.append(svg('rect',{x,y:0,width:count*STEP,height:30,fill:i%2?'#e8f0ed':'#eef5f1'}));
      chart.append(svg('text',{x:x+11,y:20,'font-size':13,'font-weight':700,fill:COLORS[d.id]??'#115c5f'},'D'+d.id.slice(1)+' · '+rowDate(d.date)+'  '+d.title));
      if(i)chart.append(svg('line',{x1:x,y1:0,x2:x,y2:H,stroke:'#9bb3b0','stroke-dasharray':'5 4','stroke-width':1}));
    });
    for(let v=lo;v<=hi+interval/100;v+=interval){
      const y=py(v);
      chart.append(svg('line',{x1:0,y1:y,x2:W,y2:y,stroke:v===0?'#839c98':'#dce7e3','stroke-width':v===0?1.5:.9}));
      axis.append(svg('text',{x:AXIS-6,y:y+4,'text-anchor':'end','font-size':12,fill:'#526970'},Number(v.toFixed(2))));
    }
    axis.append(svg('line',{x1:AXIS-1,y1:0,x2:AXIS-1,y2:H,stroke:'#dfe8e5'}));
    rows.forEach(({s},i)=>{const state=getState(s.id),x=px(i);if(state!=='pending')chart.append(svg('rect',{x:x-24,y:TOP-4,width:48,height:H-TOP-BOTTOM+10,rx:8,fill:state==='visited'?'#ddf5e7':'#edf0f2'}));});
    for(const [key,color] of spec.series){
      let path='',previous=false;
      rows.forEach(({wx},i)=>{const v=wx?.[key];if(!num(v)){previous=false;return;}path+=(previous?' L ':' M ')+px(i)+' '+py(v);previous=true;});
      if(path)chart.append(svg('path',{d:path,fill:'none',stroke:color,'stroke-width':2.7,'stroke-linecap':'round','stroke-linejoin':'round'}));
      rows.forEach(({wx},i)=>{const v=wx?.[key];if(!num(v))return;const x=px(i),y=py(v);
        chart.append(svg('circle',{cx:x,cy:y,r:5,fill:color,stroke:'white','stroke-width':1.5}));
        const offset=metric==='temperature'&&key.endsWith('_min')?17:-10;
        chart.append(svg('text',{x,y:y+offset,'text-anchor':'middle','font-size':12,'font-weight':650,fill:color},Math.round(v*10)/10));
      });
    }
    rows.forEach(({d,s},i)=>{
      const hit=svg('rect',{x:i*STEP,y:30,width:STEP,height:H-30,fill:'transparent',class:'plot-hit','data-step-id':s.id,role:'button',tabindex:0,'aria-label':s.name+' '+stateName[getState(s.id)]+' · 查看详细天气和打卡'});
      hit.append(svg('title',{},s.name+' · '+stateName[getState(s.id)]));
      hit.addEventListener('click',()=>openPoint(d,s));hit.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openPoint(d,s)}});chart.append(hit);
    });
    return {axis,chart,width:W};
  }
  function renderWeather(w){
    const mount=document.querySelector('#wx');if(!mount||!DATA.plan)return false;
    const old=mount.querySelector('.wx-scroll'),oldScroll=old?.scrollLeft??0,changed=lastPick!==pick;
    lastPick=pick;
    const metrics=el('div',null,'weather-metrics');metrics.setAttribute('role','group');metrics.setAttribute('aria-label','天气指标');
    for(const [k,v] of Object.entries(specs)){const b=btn(v.label,()=>{metric=k;renderWeather(curr())});b.setAttribute('aria-pressed',String(metric===k));metrics.append(b)}
    const info=el('p','左右滑动查看五天沿途天气 · 点击图中任一点或地名，查看详情、打卡、照片与感想。','wx-help');
    const rows=[],days=[];for(const d of DATA.plan.days){days.push({d,start:rows.length,count:d.steps.length});for(const s of d.steps)rows.push({d,s,wx:w?.data?.[weatherKey(s)]?.[d.date]})}
    const card=el('article',null,'wx-card wx-full-chart'),head=el('div',null,'wx-card-head'),title=el('strong','五日沿途天气 · 23 站'),legend=el('div',null,'wx-legend');
    for(const [,color,l] of specs[metric].series){const k=el('b','● '+l);k.style.color=color;legend.append(k)}head.append(title,legend);
    const dateNav=el('div',null,'wx-days');dateNav.setAttribute('aria-label','跳转日期');const dayButtons=[];
    const graph=plot(rows,days),graphRow=el('div',null,'wx-graph-row'),fixed=el('div',null,'wx-fixed-axis'),scroll=el('div',null,'wx-scroll'),canvas=el('div',null,'wx-canvas');scroll.tabIndex=0;scroll.setAttribute('aria-label','沿路线左右滚动的完整天气图');
    fixed.append(graph.axis);canvas.style.width=graph.width+'px';canvas.append(graph.chart);scroll.append(canvas);graphRow.append(fixed,scroll);
    const points=el('div',null,'wx-points');points.style.gridTemplateColumns='repeat('+rows.length+','+STEP+'px)';
    rows.forEach(({d,s,wx},i)=>{const state=getState(s.id),b=btn(null,()=>openPoint(d,s),'wx-point');b.dataset.stepId=s.id;b.dataset.state=state;b.style.setProperty('--point-color',COLORS[d.id]);if(days.some(x=>x.start===i))b.classList.add('wx-day-start');
      b.append(el('strong',weatherKey(s)),el('small',state==='visited'?'✓ 已经过':state==='skipped'?'× 已跳过':wx?wxDesc(wx.weather_code):'未覆盖'));
      b.setAttribute('aria-label',s.name+' '+stateName[state]+' 查看天气、打卡及日记');points.append(b)});canvas.append(points);
    const goDay=entry=>scroll.scrollTo({left:entry.start*STEP,behavior:'smooth'});
    for(const entry of days){const b=btn('D'+entry.d.id.slice(1)+' '+rowDate(entry.d.date),()=>goDay(entry));b.type='button';b.style.setProperty('--day-accent',COLORS[entry.d.id]);b.setAttribute('aria-pressed','false');dateNav.append(b);dayButtons.push(b)}
    const nav=el('div',null,'wx-scroll-nav'),back=btn('‹ 向左',()=>scroll.scrollBy({left:-Math.max(STEP*2,scroll.clientWidth*.82),behavior:'smooth'})),forward=btn('向右 ›',()=>scroll.scrollBy({left:Math.max(STEP*2,scroll.clientWidth*.82),behavior:'smooth'})),now=el('span','','wx-scroll-label');now.setAttribute('aria-live','polite');nav.append(back,now,forward);
    const sync=()=>{const x=scroll.scrollLeft/STEP+0.1;let idx=0;days.forEach((v,i)=>{if(v.start<=x)idx=i});dayButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===idx)));now.textContent=days[idx].d.title;back.disabled=scroll.scrollLeft<2;forward.disabled=scroll.scrollLeft>=scroll.scrollWidth-scroll.clientWidth-2};
    scroll.addEventListener('scroll',sync,{passive:true});
    card.append(head,dateNav,graphRow,nav);
    const backup=btn('导出 / 导入私有日记',openBackup);backup.className='backup-desktop';mount.replaceChildren(metrics,info,card,backup);
    const target=days.find(x=>x.d.id===pick);scroll.scrollLeft=changed&&target?target.start*STEP:oldScroll;sync();
    return true;
  }
  function database(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      if(!window.indexedDB){reject(Error('浏览器不支持本地日记'));return}
      const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('请先关闭旧页面'));
    }).catch(e=>{dbPromise=null;throw e});
    return dbPromise;
  }
  async function transact(mode,op){
    const db=await database();return new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,mode);let req;try{req=op(tx.objectStore(STORE))}catch(e){tx.abort();reject(e);return}
      tx.oncomplete=()=>resolve(req?.result);tx.onerror=()=>reject(tx.error||req?.error);tx.onabort=()=>reject(tx.error||Error('保存已中止'));
    });
  }
  const fresh=id=>({id,note:'',photos:[]});
  const read=id=>transact('readonly',s=>s.get(id)).then(r=>r||fresh(id));
  const save=r=>transact('readwrite',s=>s.put(r));
  const all=()=>transact('readonly',s=>s.getAll());
  function clearURLs(){for(const u of photoURLs)URL.revokeObjectURL(u);photoURLs=[]}
  function status(t){const p=document.querySelector('#journal-status');if(p)p.textContent=t}
  function setBusy(v){busy=v;for(const b of content().querySelectorAll('[data-journal-control]'))b.disabled=v;const ta=document.querySelector('#journal-note');if(ta)ta.disabled=v||!record}
  function closePoint(){
    if(busy)return;
    if(dirty&&!window.confirm('感想尚未保存，确定关闭？'))return;
    dialog().close();selected=null;record=null;dirty=false;opened++;clearURLs();
  }
  function updateState(){
    if(!selected||!dialog()?.open)return;const state=getState(selected.s.id);
    const badge=document.querySelector('#checkpoint-state');if(badge)badge.textContent=stateName[state]+(storageOK?' · 仅此浏览器':' · 暂无法持久保存');
    for(const b of content().querySelectorAll('[data-value]'))b.setAttribute('aria-pressed',String(b.dataset.value===state));
  }
  function viewPhotos(){
    clearURLs();const list=document.querySelector('#journal-photos');if(!list||!record)return;list.replaceChildren();
    (record.photos||[]).forEach((p,i)=>{
      const cell=el('div',null,'journal-photo'),img=el('img');img.alt='照片 '+(i+1);img.loading='lazy';
      const u=URL.createObjectURL(p.blob);photoURLs.push(u);img.src=u;
      const a=el('a');a.href=u;a.target='_blank';a.rel='noopener';a.setAttribute('aria-label','查看照片 '+(i+1));a.append(img);
      const del=btn('×',()=>removePhoto(i));del.dataset.journalControl='';del.setAttribute('aria-label','移除照片 '+(i+1));cell.append(a,del);list.append(cell);
    });
  }
  async function saveDraft(photos=record?.photos||[]){
    if(!selected||!record)return false;const note=document.querySelector('#journal-note').value;
    const next={id:selected.s.id,note,photos};
    try{await save(next);record=next;dirty=false;status('已保存到此浏览器。');viewPhotos();return true}
    catch(e){status('保存失败：'+(e?.name==='QuotaExceededError'?'设备存储空间不足，请先导出备份。':'设备本地存储不可用。'));return false}
  }
  function imageDecode(file){
    return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{URL.revokeObjectURL(url);resolve(img)};img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('无法读取图片'))};img.src=url});
  }
  async function photoFrom(file){
    if(!file.type.startsWith('image/')||file.type==='image/svg+xml'||file.size>30*1024*1024)throw Error('只支持 30 MB 以内的普通照片');
    const im=await imageDecode(file),scale=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('照片压缩失败')),'image/jpeg',.82));
    return {blob}; // no original EXIF, filename or timestamp retained
  }
  async function addPhotos(files){
    if(busy||!record||!files.length)return;
    const available=MAX_PHOTOS-record.photos.length;if(available<=0){status('每个地点最多 8 张照片。');return}
    setBusy(true);status('正在压缩照片并保存…');let added=[],failed=0;
    for(const f of Array.from(files).slice(0,available)){try{added.push(await photoFrom(f))}catch{failed++}}
    if(added.length&&await saveDraft([...record.photos,...added]))status('已保存 '+added.length+' 张照片。'+(failed?' '+failed+' 张无法读取。':'')+(files.length>available?' 超出 8 张上限的照片未添加。':''));
    else if(!added.length)status('未能添加照片。请使用 JPG、PNG 等浏览器可解码的图片。');
    setBusy(false);
  }
  async function removePhoto(i){
    if(busy||!record||!window.confirm('移除此地点的这张本地照片？'))return;setBusy(true);await saveDraft(record.photos.filter((_,j)=>j!==i));setBusy(false);
  }
  function makeHeader(title,sub,close){
    const header=el('div',null,'checkpoint-head'),copy=el('div'),h=el('h2',title);h.id='checkpoint-title';copy.append(h,el('p',sub));const exit=btn('×',close);exit.setAttribute('aria-label','关闭');header.append(copy,exit);return header;
  }
  async function openPoint(d,s){
    if(busy)return;if(dialog().open&&dirty&&!window.confirm('感想尚未保存，继续切换地点？'))return;
    const run=++opened;selected={d,s};record=null;dirty=false;clearURLs();const box=content();box.replaceChildren(makeHeader(s.name,'D'+d.id.slice(1)+' · '+rowDate(d.date)+' · '+s.phase+' · '+s.type,closePoint));
    const badge=el('p');badge.id='checkpoint-state';box.append(badge);
    const info=el('div',null,'checkpoint-info');info.append(el('strong',s.action),el('p',s.detail));box.append(info);
    const x=readWx(d,s),w=el('div',null,'checkpoint-weather');for(const [title,value] of [['低温 / 高温',num(x?.temperature_2m_min)&&num(x?.temperature_2m_max)?Math.round(x.temperature_2m_min)+' / '+Math.round(x.temperature_2m_max)+'°':'未覆盖'],['日最大阵风',showValue(x?.wind_gusts_10m_max,'km/h')],['日降雪',showValue(x?.snowfall_sum,'cm')]]){
      const div=el('div');div.append(el('strong',value),el('small',title));w.append(div);
    }box.append(w,el('p',(alias[s.id]?'气象点：'+weatherKey(s)+'镇区（服务区区域参考） · ':'')+wxDesc(x?.weather_code)+' · '+rowSource(d,x),'privacy-note'));
    const actions=el('div',null,'checkpoint-actions');for(const [state,label] of [['visited','✓ 已经过'],['skipped','× 跳过'],['pending','撤销打卡']]){const b=btn(label,()=>setCheckpointState(s.id,state));b.dataset.value=state;actions.append(b)}box.append(actions);
    const nav=el('div',null,'journal-controls'),loc=btn('地图定位',()=>{closePoint();if(dialog().open)return;selectDay(d.id);if(map&&s.position)map.setView(s.position,Math.max(map.getZoom(),10));document.querySelector('#mapframe').scrollIntoView({block:'start'})});
    nav.append(loc,anchor(amap(s.query),'高德查看'));box.append(nav,el('h3','我的旅途日记'));
    const ta=el('textarea');ta.id='journal-note';ta.placeholder='记下这一站的风景、感想或补电体验…';ta.maxLength=10000;ta.setAttribute('aria-label','地点感想');ta.disabled=true;ta.oninput=()=>{dirty=true;status('尚未保存，点击保存即可。')};box.append(ta);
    const controls=el('div',null,'journal-controls'),saveBtn=btn('保存感想',async()=>{if(busy||!record)return;setBusy(true);await saveDraft();setBusy(false)},'save');saveBtn.dataset.journalControl='';saveBtn.disabled=true;
    const input=el('input');input.type='file';input.accept='image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif';input.multiple=true;input.hidden=true;input.dataset.journalControl='';input.disabled=true;input.onchange=()=>{void addPhotos(input.files);input.value=''};
    const upload=btn('＋ 添加照片',()=>input.click());upload.dataset.journalControl='';upload.disabled=true;controls.append(saveBtn,upload,input,btn('备份日记',()=>{if(dirty&&!window.confirm('未保存感想不会进入备份，继续？'))return;openBackup()}));box.append(controls);
    const st=el('p','读取本地日记…','journal-status');st.id='journal-status';st.setAttribute('aria-live','polite');const photos=el('div',null,'journal-photos');photos.id='journal-photos';box.append(st,photos,el('p','照片缩小并去除原图元数据，感想与照片只保存在本机浏览器。不会上传或公开，也不会跟随站点更新自动同步。请在停车后操作，建议定期导出备份。','privacy-note'));
    if(!dialog().open)dialog().showModal();updateState();
    try{const r=await read(s.id);if(run!==opened)return;record=r;ta.value=r.note;ta.disabled=false;saveBtn.disabled=false;upload.disabled=false;input.disabled=false;viewPhotos();status('可选择或直接粘贴照片，每个地点最多 8 张。')}
    catch{if(run===opened)status('本地日记数据库不可用；地点打卡仍可使用。')}
  }
  const dataURL=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)});
  async function exportBackup(){
    if(busy)return;setBusy(true);status('正在准备备份…');
    try{const records=await all(),out={format:DB,checkpoints:Object.fromEntries(DATA.plan.days.flatMap(d=>d.steps.map(s=>[s.id,getState(s.id)]))),entries:await Promise.all(records.map(async r=>({id:r.id,note:r.note,photos:await Promise.all(r.photos.map(p=>dataURL(p.blob)))})))};
      const href=URL.createObjectURL(new Blob([JSON.stringify(out)],{type:'application/json'})),a=el('a');a.href=href;a.download='京蒙环线-私有日记备份.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),2000);status('已发起本地下载，请妥善保管备份。');
    }catch{status('备份失败：本地存储不可用或空间不足。')}finally{setBusy(false)}
  }
  async function importBackup(file){
    if(busy||!file)return;if(file.size>120*1024*1024){status('备份过大（上限120 MB）。');return}setBusy(true);status('检查备份格式…');
    try{const data=JSON.parse(await file.text()),known=new Set(DATA.plan.days.flatMap(d=>d.steps.map(s=>s.id)));
      if(data.format!==DB||!Array.isArray(data.entries)||data.entries.length>known.size||!data.checkpoints||typeof data.checkpoints!=='object')throw Error('格式不正确');
      const seen=new Set(),entries=[];for(const r of data.entries){if(!known.has(r.id)||seen.has(r.id)||typeof r.note!=='string'||r.note.length>10000||!Array.isArray(r.photos)||r.photos.length>MAX_PHOTOS)throw Error('地点或内容无效');seen.add(r.id);
        const photos=[];for(const str of r.photos){if(typeof str!=='string'||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(str)||str.length>8*1024*1024)throw Error('照片无效');const raw=atob(str.split(',')[1]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));photos.push({blob:new Blob([bytes],{type:'image/jpeg'})})}entries.push({id:r.id,note:r.note,photos});
      }
      for(const [id,val] of Object.entries(data.checkpoints))if(!known.has(id)||!['pending','visited','skipped'].includes(val))throw Error('打卡状态无效');
      if(!window.confirm('导入将覆盖备份中对应地点的日记和打卡；其他地点保留。确定继续？')){status('已取消导入。');return}
      await transact('readwrite',store=>{for(const r of entries)store.put(r)});
      for(const [id,val] of Object.entries(data.checkpoints)){if(val==='pending')delete local[id];else local[id]=val}
      try{localStorage.setItem(STORAGE,JSON.stringify(local));storageOK=true}catch{storageOK=false}
      renderSide();drawMap(false);renderWx();status('已恢复 '+entries.length+' 个地点日记。'+(storageOK?'打卡也已恢复。':'打卡未能持久写入。'));
    }catch(e){status('导入失败：'+(e?.message||'格式或存储不可用'))}finally{setBusy(false)}
  }
  function openBackup(){
    if(busy)return;selected=null;record=null;dirty=false;opened++;clearURLs();content().replaceChildren(makeHeader('备份旅途日记','仅本地文件，不会上传或公开',closePoint),el('p','导出包含打卡、感想及压缩照片。可在另一台设备打开同一页面后手动导入。','checkpoint-info'));
    const ctl=el('div',null,'journal-controls'),exp=btn('导出 JSON',exportBackup,'save'),imp=btn('导入备份',()=>input.click());exp.dataset.journalControl='';imp.dataset.journalControl='';
    const input=el('input');input.type='file';input.accept='application/json,.json';input.hidden=true;input.dataset.journalControl='';input.onchange=()=>{void importBackup(input.files[0]);input.value=''};ctl.append(exp,imp,input);const st=el('p','','journal-status');st.id='journal-status';st.setAttribute('aria-live','polite');content().append(ctl,st);
    if(!dialog().open)dialog().showModal();
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const d=dialog();d.addEventListener('cancel',e=>{e.preventDefault();closePoint()});
    d.addEventListener('click',e=>{if(e.target===d)closePoint()});
    d.addEventListener('paste',e=>{if(!selected||busy||!record)return;const fs=Array.from(e.clipboardData?.items||[]).filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);if(fs.length){e.preventDefault();void addPhotos(fs)}});
    document.querySelector('#journal-backup').onclick=openBackup;
    window.addEventListener('storage',e=>{if(e.key===STORAGE){try{const next=JSON.parse(e.newValue||'{}');if(next&&typeof next==='object'){local=Object.create(null);for(const [k,v] of Object.entries(next))if(/^d[1-5]-(?:start|p[1-5])$/.test(k)&&['visited','skipped'].includes(v))local[k]=v;renderSide();drawMap(false);renderWx();updateState()}}catch{}}});
  });
  window.evJourney={renderWeather,openPoint,updateState};
})();
