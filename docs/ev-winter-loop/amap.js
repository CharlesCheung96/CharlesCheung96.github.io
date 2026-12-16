'use strict';
(() => {
const tools=document.querySelector('#route-tools'), panel=document.querySelector('#route-external');
if(!tools||!panel)return;
const toggle=document.createElement('button');
toggle.type='button';toggle.className='route-provider';toggle.textContent='高德路线';
toggle.setAttribute('aria-controls','route-external');toggle.setAttribute('aria-pressed','false');
tools.append(toggle);
let selected='all', shown=false, choices, loading, nonce=0;
const permitted={d1:['北京','张家口','张北','康保'],d2:['康保','化德','朱日和','赛汉塔拉','二连浩特'],d3:['二连浩特','满都拉图','别力古台','锡林浩特'],d4:['锡林浩特','桑根达来','多伦','御道口'],d5:['御道口','围场','承德','北京']};
const label=(name,tag='span')=>{const n=document.createElement(tag);n.textContent=name;return n};
function position(step){
 // Approximate regional WGS84 -> GCJ-02 transformation for planned town anchors.
 // Not suitable for identifying highway entrances or the direction of a charging bay.
 const [lat,lon]=step.position, a=6378245, ee=.00669342162296594323, pi=Math.PI;
 if(lon<72||lon>138||lat<.8||lat>55.9)return [lon,lat,step.name].join(',');
 const x=lon-105,y=lat-35;
 const shared=(20*Math.sin(6*x*pi)+20*Math.sin(2*x*pi))*2/3;
 const dy=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x))+shared+(20*Math.sin(y*pi)+40*Math.sin(y/3*pi))*2/3+(160*Math.sin(y/12*pi)+320*Math.sin(y*pi/30))*2/3;
 const dx=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x))+shared+(20*Math.sin(x*pi)+40*Math.sin(x/3*pi))*2/3+(150*Math.sin(x/12*pi)+300*Math.sin(x/30*pi))*2/3;
 const rad=lat/180*pi, factor=1-ee*Math.sin(rad)**2, root=Math.sqrt(factor);
 return [(lon+dx*180/(a/root*Math.cos(rad)*pi)).toFixed(6),(lat+dy*180/(a*(1-ee)/(factor*root)*pi)).toFixed(6),step.name].join(',');
}
function href(day){
 const allowed=permitted[day.id];const points=(day.steps??[]).filter(p=>p.position?.length===2&&allowed?.includes(p.name)).map(position);
 if(points.length<2)return null;
 const u=new URL('https://www.amap.com/ssr/embed/dir');
 u.search=new URLSearchParams({from:points[0],to:points.at(-1),via:points.slice(1,-1).join(';'),type:'car',policy:'1',platform:'pc',src:'xringz-ev-trip'});
 return u;
}
async function render(){
 const id=++nonce;toggle.setAttribute('aria-pressed',String(shown));panel.hidden=!shown;
 if(!shown){panel.replaceChildren();return}
 const node=label('','div');node.className='amap-toolbar';
 const desc=label('高德独立算路 · 可能与行程图不同','strong');node.append(desc);
 const note=label('不含本站充电标记、深灰备用线或打卡；优先高速仍以行程和出发时导航为准。','p');note.className='amap-hint';
 panel.replaceChildren(node,note);
 if(selected==='all'){note.textContent='先选 D1–D5 查看当天高德参考路线。';return}
 try{
   loading??=fetch('./plan.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('plan');return r.json()}).catch(e=>{loading=null;throw e});
   choices??=(await loading).days; if(id!==nonce)return;
   const day=choices.find(d=>d.id===selected),url=day&&href(day);
   if(!url){note.textContent='当天没有可用高德参考路线，可返回行程地图。';return}
   const link=label('在新标签页打开','a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';node.append(link);
   const frame=document.createElement('iframe');frame.title=day.title+' · 高德参考路线';frame.referrerPolicy='strict-origin-when-cross-origin';frame.setAttribute('allowfullscreen','');frame.src=url;
   if(selected==='d2')note.textContent='已把朱日和镇列入途经点。高德另行算路；高速出入口和充电桩请按当天导航核实。';
   if(selected==='d5')note.textContent='显示御道口经围场、承德的主线；从多伦返回的备用路线请看本站行程地图。';
   panel.append(frame);
 }catch{if(id===nonce)note.textContent='高德路线数据暂不可用，请返回行程地图再试。'}
}
toggle.addEventListener('click',()=>{selected=document.querySelector('#days [aria-pressed="true"]')?.dataset.day??selected;shown=!shown;toggle.textContent=shown?'返回行程地图':'高德路线';void render()});
window.addEventListener('ev:day',e=>{selected=e.detail.day;if(shown)void render()});
})();