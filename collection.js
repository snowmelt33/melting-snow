/* 图鉴只从正式阅读接收已发生的事实。引擎计算当前路线时不读取它。 */
'use strict';
const SnowCollection=(()=>{
 function create(book,storage,path,warn=()=>{}){
  const key='snow-collection-v1:'+path+':'+book.volume;
  const photos=new Map(),events=new Set(),complete=new Map();
  let warned=false;
  function warning(){if(!warned){warned=true;warn()}}
  function refresh(){
   try{
    const prior=JSON.parse(storage.getItem(key)||'{}');
    for(const [id,date] of prior.photos||[])if(!photos.has(id))photos.set(id,date);
    for(const id of prior.events||[])events.add(id);
    for(const [id,meta] of prior.complete||[])if(!complete.has(id))complete.set(id,meta)
   }catch{warning()}
  }
  function save(){
   refresh();
   try{
    storage.setItem(key,JSON.stringify({photos:[...photos],events:[...events],complete:[...complete]}))
   }catch{warning()}
  }
  refresh();
  function collect(d){
   let changed=false;
   for(const pic of d.album)if(!photos.has(pic.uid)){photos.set(pic.uid,pic.date);changed=true}
   for(const id of d.hits)if(!events.has(id)){events.add(id);changed=true}
   if(changed)save()
  }
  // 走出范围才开放回放。记录上下文，不记录分支答案或分数。
  function finish(trail,at,next){
   const p=book.pages[trail[at].id];
   if(p.span==null||book.pages[next]?.span===p.span)return;
   const span=book.spans[p.span];
   let first=at;
   while(first>0&&book.pages[trail[first-1].id].span===p.span)first--;
   if(trail[first].id!==span.first)return;
   const d=SnowBook.walk(book,trail,at),origin=SnowBook.pageAt(book,trail,first);
   let changed=false;
   for(const e of span.records){
    if(!span.ending&&!d.hits.has(e.id))continue;
    const meta={day:origin.day,date:origin.date,scene:origin.scene,ep:origin.ep,name:d.name};
    if(!complete.has(e.id)||JSON.stringify(meta)!==JSON.stringify(complete.get(e.id))){
     events.add(e.id);complete.set(e.id,meta);changed=true
    }
   }
   if(changed)save()
  }
  function restore(trail,at){
   if(!trail.length)return;
   collect(SnowBook.walk(book,trail,at,true));
   for(let i=0;i<at;i++)finish(trail,i,trail[i+1].id)
  }
  // 图鉴照片使用副本，避免把跨周目的显示日期写回剧本。
  const catalogue=book.photos.filter(p=>p.collect).map(p=>({...p}))
   .sort((a,b)=>a.uid.localeCompare(b.uid,'en',{numeric:true}));
  function list(folder){
   return catalogue.filter(p=>p.folder===folder).map(p=>{
    if(photos.get(p.uid))p.date=photos.get(p.uid);
    return p
   })
  }
  function replay(id){
   const e=book.events.find(e=>e.id===id),meta=complete.get(id);
   const span=book.spans[e?.span];
   if(!span||!meta||!events.has(id))return;
   const pages=[],bound=i=>i!=null&&i>=span.first&&i<=span.last?i:null;
   // 回放走独立的临时页面和路线。区间外的出口统一返回图鉴。
   for(let i=span.first;i<=span.last;i++){
    const p=book.pages[i];
    const page={...p,next:bound(p.next),extra:undefined,trigger:undefined,endings:undefined,
     checks:undefined,points:[],events:[],rules:undefined,filtered:false,
     options:p.options.map(o=>({...o,points:[],next:bound(o.next)})),
     date:p.date||meta.date,day:p.day||meta.day,scene:p.scene||meta.scene,ep:p.ep||meta.ep,
     music:span.ending?p.music:undefined};
    if(p.letterIds){
     page.letterIds=p.letterIds.filter(i=>bound(i)!=null);
     if(!page.letterIds.length)page.letterIds=undefined
    }
    if(p.photos){
     page.photos=p.photos.filter(pic=>!pic.collect||photos.has(pic.uid)).map(pic=>({...pic,date:page.date}));
     if(!page.photos.length)delete page.photos
    }
    pages[i]=page
   }
   return {book:{pages,fields:[],events:[],spans:[],extras:new Map()},trail:[{id:span.first,name:meta.name}],
    ending:!!span.ending,title:e.name}
  }
  return {key,photos,events,complete,refresh,collect,finish,restore,list,replay}
 }
 return {create}
})();
if(typeof module!=='undefined')module.exports=SnowCollection;
