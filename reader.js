'use strict';
const $=q=>document.querySelector(q);
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const actions=['当前路线','照片栏','数值与事件','基础设置'];
const labels=['当前数值','变化记录','额外事件','关键事件'];
const pages=['route','gallery','data','settings'];
const cover=$('#screen'),reader=$('#reader'),drawer=$('#drawer'),story=$('#story'),viewer=$('#viewer'),advance=$('#advance');
function toast(str){
 clearTimeout(toastTimer);$('#toast').textContent=str;$('#toast').classList.add('show');
 toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2000)
}

const home=$('#home'),skip=$('#skipVideo');
// 配乐跟随当前阅读路径。Web Audio 的增益曲线与翻页定时器相互独立。
// 只解码当前需要的曲目，不预取未走到的分支。每个播放实例只用一次。
function createScore(button){
 const pref='snow-bgm-enabled-v1';
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 let enabled=true,ctx=null,cueKey=null,track=null,voice=null,away=false;
 try{enabled=localStorage.getItem(pref)!=='off'}catch{}
 const audible=()=>enabled&&!document.hidden&&!away;
 function paint(){
  for(const el of [button,document.getElementById('chatMusic')]){
   if(!el)continue;
   el.title=enabled?'关闭音乐':'开启音乐';
   el.setAttribute('aria-label',el.title);
   el.setAttribute('aria-pressed',String(enabled));
  }
 }
 // 只在点击事件内创建或解锁上下文。后续加载、解码均不阻塞阅读。
 function unlock(){
  if(!audible()||!AudioCtx)return;
  try{
   if(!ctx||ctx.state==='closed'){
    ctx=new AudioCtx();
    ctx.onstatechange=()=>{if(ctx.state==='running')pump()};
    const silent=ctx.createBufferSource();
    silent.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
    silent.connect(ctx.destination);
    silent.onended=()=>silent.disconnect();
    silent.start();
   }
   if(ctx.state!=='running')ctx.resume().then(pump).catch(()=>{});
   pump()
  }catch{} // 音频不可用时照常阅读
 }
 function release(v){
  v.source.onended=null;
  try{v.source.stop()}catch{}
  v.source.disconnect();v.gain.disconnect();
  if(voice===v)voice=null
 }
 function pause(){
  const v=voice;
  if(!v)return;
  if(track===v.item)track.offset=Math.max(0,ctx.currentTime-v.start);
  release(v)
 }
 function fade(seconds){
  const v=voice;
  if(!v)return;
  if(!seconds||!audible()||ctx.state!=='running'){release(v);return}
  if(v.leaving)return; // 快速连翻时不重置旧曲的淡出计时
  v.leaving=true;
  const now=ctx.currentTime,g=v.gain.gain,from=g.value;
  g.cancelScheduledValues(now);
  g.setValueAtTime(from,now);
  g.linearRampToValueAtTime(0,now+seconds);
  v.source.stop(now+seconds);
 }
 async function load(item){
  item.request=new AbortController();
  try{
   const res=await fetch('./assets/audio/'+encodeURIComponent(item.file),{signal:item.request.signal});
   if(!res.ok)return;
   const bytes=await res.arrayBuffer();
   if(item!==track)return;
   const buffer=await ctx.decodeAudioData(bytes);
   if(item===track){item.buffer=buffer;pump()}
  }catch{}finally{
   item.request=null;
   if(item===track&&!item.buffer)track=null; // 缺文件、解码失败、请求被取消
  }
 }
 function pump(){
  const item=track;
  if(!item||!audible()||!ctx||ctx.state!=='running')return;
  if(!item.buffer){if(!item.request)load(item);return}
  if(voice)return; // 旧曲的 onended 会在淡出结束时接力
  if(item.offset>=item.buffer.duration){track=null;return}
  try{
   const source=ctx.createBufferSource(),gain=ctx.createGain(),now=ctx.currentTime;
   const v=voice={source,gain,item,start:now-item.offset,leaving:false};
   source.loop=false;source.buffer=item.buffer;
   source.connect(gain);gain.connect(ctx.destination);
   gain.gain.setValueAtTime(0,now);
   gain.gain.linearRampToValueAtTime(.8,now+(item.offset ? .18 : .85));
   source.onended=()=>{
    if(voice!==v)return;
    release(v);
    if(track===item)track=null; // 保留 cueKey，翻页或再次打开开关不会重播
    pump()
   };
   source.start(now,item.offset)
  }catch{if(voice)release(voice);track=null}
 }
 function select(cue,rewind=false){
  const key=cue?.key??null;
  if(key===cueKey)return;
  cueKey=key;
  track?.request?.abort();
  const cmd=cue?.command;
  const file=cmd&&cmd!=='渐弱'&&cmd!=='停止';
  track=file?{file:cmd,offset:0}:null;
  fade(!cmd||cmd==='停止'?0:rewind ? .2 : cmd==='渐弱'?2.5:1.8);
  pump()
 }
 function toggle(){
  enabled=!enabled;
  try{localStorage.setItem(pref,enabled?'on':'off')}catch{}
  if(enabled)unlock();else pause();
  paint()
 }
 function chatButton(){
  const other=button.cloneNode(true);
  other.id='chatMusic';other.onclick=toggle;
  return other
 }
 button.onclick=toggle;paint();
 // Safari 切回前台后若需新手势，在下一次实际点击时重试。
 document.addEventListener('click',e=>{
  if(ctx&&ctx.state!=='running'&&!e.target.closest('#music,#chatMusic'))unlock()
 },true);
 function foreground(){
  if(!audible())pause();
  else if(ctx)unlock()
 }
 document.addEventListener('visibilitychange',foreground);
 window.addEventListener('pagehide',()=>{away=true;pause()});
 window.addEventListener('pageshow',()=>{away=false;foreground()});
 return {unlock,select,chatButton}
}
const score=createScore($('#music'));
let lastMusicPage=-1;
function resetScore(){
 lastMusicPage=-1;score.select(null)
}

const cache=new Map(),folders=['与 X 有关的回忆','现在'];
let book,trail=[],at=0,rev=0,scale=1,tab=0,mode='',openGroup='',menuOrigin=true,locked=false,toastTimer,album=[],photoIndex=0,chosen,activeVideo=null,finished=false,last=-500;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const html=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const current=()=>SnowBook.pageAt(book,trail,at), step=()=>trail[at], data=()=>SnowBook.walk(book,trail,at,true);
const text=t=>html(String(t||'').includes('{NPC}')?String(t).replaceAll('{NPC}',()=>data().name||'第八位入住者'):t);
const tag=s=>s?'<div class="tag">'+html(s)+'</div>':'';
const env=insert=>'<span class="env"><svg class="flap"><use href="#flap"/></svg>'+(insert||'')+'<svg class="front"><use href="#front"/></svg></span>';
const later=(fn,ms)=>{let r=rev;setTimeout(()=>{if(r===rev)fn()},ms)};
const cap=p=>'<div class="caption"><span class="meta">'+html(p.date)+'</span><span>'+html(p.caption)+'</span></div>';
function setScale(s){scale=s;document.documentElement.style.setProperty('--size',[14.5,16,18][s]+'px')}
const rooms=Object.assign(Object.create(null),typeof SnowRooms==='undefined'?{}:SnowRooms);
let archive,replaying=null;
const fromTitle=()=>mode==='memories'||mode==='collection';
function remember(){if(!replaying&&step())archive.collect(data())}
function store(){if(replaying)return;try{localStorage.setItem(book.key,JSON.stringify({trail,at,scale,chatSpeed}))}catch{toast('当前浏览器未能保存进度')}}
// 按已知版本迁移存档。沿原选项恢复路线，避开已合并或删除的页面。
// 老聊天室没有对应的双语进度，停在新聊天室入口。原记录保留。
function previousSave(b){
 // Day 3 接在原 112 页之后。旧档的聊天室仍是第 111 号页，保留所有选择和对话游标。
 if(b.key==='snow-reader-v1-8j0dqg'){
  const key='snow-reader-v1-15cac36';
  return JSON.parse(localStorage.getItem(key))??previousSave({...b,key})
 }
 // 已核对过的 112 页版本。仅在页面与选项顺序相同的版本之间迁移。
 if(b.key==='snow-reader-v1-15cac36'){
  const key='snow-reader-v1-2nis82';
  return JSON.parse(localStorage.getItem(key))??previousSave({...b,key})
 }
 // Day 2 新增生日约会标记，112 页的编号及路线未变，旧档按实际路线重新计算事件。
 if(b.key==='snow-reader-v1-2nis82'){
  const key='snow-reader-v1-e8f35l';
  return JSON.parse(localStorage.getItem(key))??previousSave({...b,key})
 }
 if(b.key==='snow-reader-v1-e8f35l'){
  // 这一稿将 DAY 1 入住的两页合在一起。早期进度先依原路径迁移，再折叠该页。
  const old=JSON.parse(localStorage.getItem('snow-reader-v1-u383g7'))??legacySave(b,1);
  if(!old?.trail?.[old.at])return null;
  const path=[];let position=0;
  for(const [i,s] of old.trail.entries()){
   if(s.id!==16)path.push({...s,id:s.id>16?s.id-1:s.id});
   if(i===old.at)position=path.length-1
  }
  return {...old,trail:path,at:position}
 }
 if(b.key!=='snow-reader-v1-u383g7')return null;
 return legacySave(b,0)
}
function legacySave(b,shift){
 const page=id=>b.pages[shift&&id>=16?id-1:id];
 const prev=JSON.parse(localStorage.getItem('snow-reader-v1-iazwzw'));
 if(!prev?.trail?.[prev.at]||prev.trail[0].id!==0)return null;
 const path=[];let id=0,position=-1;
 for(const [i,old] of prev.trail.entries()){
  if(i===prev.at)position=path.length;
  if(page(id)?.type==='来信信封'){
   path.push({id});id++;
  }
  if(page(id)?.type==='聊天室'){
   path.push({id});if(position<0)position=path.length-1;break
  }
  const {scroll, ...saved}=old;
  path.push({...saved,id});
  if(i<prev.trail.length-1){
   if(shift&&id===15){id++;continue}
   const view=shift?path.filter(s=>s.id!==16).map(s=>({...s,id:s.id>16?s.id-1:s.id})):path;
   const p=SnowBook.pageAt(b,view);
   id=p.options.length?p.options[old.pick]?.next:p.next;
   if(shift&&id>15)id++;
   if(id==null)return null
  }
 }
 return {trail:path,at:position,scale:prev.scale}
}
function useBook(content){
 const b=SnowBook.parse(content);
 for(const p of b.pages)if(p.type==='聊天室')SnowChat.check(rooms[p.title]);
 book=b;trail=[];at=0;cache.clear();
 let storage;
 try{storage=localStorage}catch{}
 const path=(location.pathname||'/').replace(/index\.html$/,'');
 archive=SnowCollection.create(book,storage,path,()=>toast('当前浏览器无法保存收藏，关闭后可能丢失'));
 try{
  const save=JSON.parse(localStorage.getItem(b.key))??previousSave(b);
  if(save&&save.trail[save.at]&&save.trail.every(s=>b.pages[s.id])){trail=save.trail;at=save.at;setScale(save.scale);chatSpeed=[1,2,4].includes(save.chatSpeed)?save.chatSpeed:1}
 }catch{}
 if(trail.length){
  try{archive.restore(trail,at)}catch{trail=[];at=0;toast('无法读取旧进度，原存档仍保留')}
 }
 renderHome()
}
async function loadFile(name){
 try{
  const res=await fetch('./story/'+name+'.txt?v=collection1',{cache:'no-cache'});
  if(!res.ok)throw new Error('无法读取 story/'+name+'.txt');
  const draft=await res.text(),lines=draft.split(/\r?\n/);
  const owners=lines.map(()=>name+'.txt');
  const chunks=await Promise.all(lines.map(async (line,i)=>{
   const inc=line.trim().match(/^【引入[|｜]([a-zA-Z0-9_-]+\.txt)】$/);
   if(!inc)return line;
   const r=await fetch('./story/'+inc[1],{cache:'no-cache'});
   if(!r.ok)throw new Error('无法读取 story/'+inc[1]);
   owners[i]=inc[1];return (await r.text()).replace(/^\uFEFF/,'')
  }));
  const source=chunks.join('\n');
  const files=new Set([...source.matchAll(/^[ \t]*【聊天室[|｜]\s*([a-zA-Z0-9_-]+\.txt)\s*】/gm)].map(m=>m[1]));
  await Promise.all([...files].map(async file=>{
    const r=await fetch('./story/'+file,{cache:'no-cache'});
    if(!r.ok)throw new Error('无法读取 story/'+file);
    rooms[file]=SnowChat.fromText(await r.text(),file)
  }));
  try{useBook(source)}catch(err){
   // 对作者显示拆分后实际需要改的文件和行号。
   const where=chunks.flatMap((chunk,i)=>chunk.split(/\r?\n/).map((_,j)=>[owners[i],owners[i]===name+'.txt'?i+1:j+1]));
   throw Error(err.message.replace(/第 (\d+) 行/g,(whole,n)=>{
    const row=where[+n-1];return row?row[0]+' 第 '+row[1]+' 行':whole
   }))
  }
 }catch(e){renderHome(e.message)}
}
function stop(){
 rev++;skip.hidden=true;skip.onclick=null;activeChat?.destroy();activeChat=null;reader.classList.remove('chatting');if(activeVideo){activeVideo.pause();activeVideo.removeAttribute('src');activeVideo.load();activeVideo=null}}
function renderHome(error=''){
 resetScore();
 stop();finished=false;reader.hidden=true;cover.hidden=true;reader.inert=false;reader.style.visibility='';home.hidden=false;mode='';
 const canRead=book&&!error;

 home.innerHTML='<div class="coverbox"><div class="hero"><h1 aria-label="融雪时刻最冷"><svg class="word-cn"><use href="#title"/></svg></h1><svg class="word-ko" aria-label="환승연애"><use href="#logo"/></svg></div><div class="begins">'+
  (canRead?'<button id="start" class="pill">'+env()+(trail.length?'继续阅读':'开始故事')+icon('next')+'</button>'+(trail.length?'<button id="reset">重新开始</button>':''):'<p class="warn">'+html(error)+'</p>')+'</div></div>'+
  (canRead?'<nav class="archiveLinks" aria-label="收藏"><button data-library="memories">相册</button><button data-library="collection">事件 / 结局</button></nav>':'');
 home.onclick=e=>{
   const link=e.target.closest('[data-library]');
   if(canRead&&link){archive.refresh();tab=0;home.hidden=true;openPanel(link.dataset.library,false)}
 };
 $('#start')?.addEventListener('click',()=>start(false));
 $('#reset')?.addEventListener('click',()=>{if(confirm('重新开始本次故事？封面相册、事件和结局会保留。'))start(true)});
}
const menuIcon=$('#menu').innerHTML;
function beginReplay(id){
 if(mode!=='collection'||replaying)return;
 const replay=archive.replay(id);if(!replay)return;
 replaying={book,trail,at,tab,chatSpeed,top:$('.sheetbody')?.scrollTop||0,title:replay.title,ending:replay.ending};
 resetScore();if(replay.ending)score.unlock();
 book=replay.book;trail=replay.trail;at=0;
 mode='';cover.hidden=true;reader.hidden=false;reader.inert=false;reader.style.visibility='';
 reader.classList.add('replaying');$('#menu').innerHTML=icon('cross');$('#menu').setAttribute('aria-label','退出回放');
 $('#music').hidden=!replay.ending;draw()
}
function exitReplay(){
 if(!replaying)return;
 stop();resetScore();
 const saved=replaying;
 ({book,trail,at,tab,chatSpeed}=saved);replaying=null;finished=false;
 reader.hidden=true;reader.classList.remove('replaying');$('#menu').innerHTML=menuIcon;
 $('#menu').setAttribute('aria-label','目录与设置');$('#music').hidden=false;
 openPanel('collection',false);$('.sheetbody').scrollTop=saved.top
}
function returnHome(){if(replaying)return exitReplay();if(trail.length)store();renderHome()}
function start(reset){
 resetScore();score.unlock();
 if(reset||!trail.length){trail=[{id:0}];at=0}
 home.hidden=true;reader.hidden=false;draw()
}
function updateScroll(){
 const more=story.scrollHeight-story.clientHeight-story.scrollTop>3;
 advance.classList.toggle('more',more);
 advance.setAttribute('aria-label',more?'向下阅读':current()?.photos&&!step()?.seen?'显示照片':'继续');
 advance.disabled=locked
}
story.onscroll=()=>{if(!reader.hidden&&trail.length){step().scroll=story.scrollTop;updateScroll()}};
new ResizeObserver(()=>{if(trail.length&&!reader.hidden)updateScroll()}).observe(story);
function waitFor(ms){locked=ms>0;updateScroll();if(ms)later(()=>{locked=false;updateScroll()},ms)}
function validTap(){return !locked&&cover.hidden&&!drawer.open&&!viewer.open&&!reader.hidden&&performance.now()-last>280}
function advanceTo(edit={}){
 if(inRoom()&&!edit.completed)return;
 if(!validTap())return;
 last=performance.now();
 if(!inRoom()&&story.scrollHeight-story.scrollTop-story.clientHeight>3&&current().type!=='视频'){
  story.scrollBy({top:story.clientHeight*.8,behavior:reduce?'instant':'smooth'});return
 }
 if(finished){renderHome();return}
 const p=current();
 if(p.photos&&!step().seen){reveal();return}
 if(p.options.length&&edit.pick==null)return;
 if(p.send&&!edit.sent)return;
 if(p.type==='名单'&&!edit.name||p.type==='接续'&&!edit.seed)return;
 const result=SnowBook.follow(book,trail,at,edit);
 if(!replaying){
  if(p.events.length)archive.collect(SnowBook.walk(book,result.history,at));
  archive.finish(result.history,at,result.end?null:result.history[result.at].id)
 }
 trail=result.history;at=result.at;store();
 locked=true;advance.disabled=true;
 $('.scene')?.classList.add('exit');
 later(()=>result.end?ending():draw(),reduce?0:380)
}
function back(){
 if(!cover.hidden||drawer.open||viewer.open)return;
 if(finished){draw();return}
 if(current().photos&&step().seen&&!story.querySelector('.before')){draw(true);return}
 if(at===0)return returnHome();
 at--;draw()
}
function ending(){
 if(replaying)return exitReplay();
 const end=book.spans[current().span]?.ending;
 resetScore();
 stop();finished=true;locked=false;advance.hidden=true;
 story.innerHTML='<div class="scene final">'+tag(end?'结局已收录':'未完待续')+'<button class="pill" data-go="route">回看路线</button><button class="pill" data-go="gallery">照片栏</button><button class="muted" data-home>返回封面</button></div>'
}
function stats(d){
 return book.fields.map(k=>'<div class="row">'+html(k)+'<strong>'+d.values[k]+'</strong></div>').join('')||'<div class="note">暂无数值记录</div>'
}
const archiveTabs=['额外事件','关键事件','结局'];
function events(d,kind,global=false){
 const all=book.events.filter(e=>e.kind===kind);
 if(all.every(e=>e.code))all.sort((a,b)=>a.code.localeCompare(b.code,'en',{numeric:true}));
 const possible=global?null:SnowBook.remaining(book,trail,at);
 const count=all.filter(e=>d.hits.has(e.id)).length;
 return '<div class="eyebrow"><span>'+kind+'</span><span>'+(global?'已解锁':'已触发')+'　'+count+' / '+all.length+'</span></div>'+
  (all.map(e=>{
    const lit=d.hits.has(e.id),canPlay=global&&lit&&e.span!=null&&archive.complete.has(e.id);
    const status=global?(canPlay?'回放':lit?'已解锁':'未解锁'):(lit?'已触发':possible.has(e.id)?'未触发':'已错过');
    const el=canPlay?'button':'div';
    return '<'+el+(canPlay?' data-replay="'+html(e.id)+'"':'')+' class="row event '+(lit?'lit':'locked')+'">'+icon('star')+
      '<span>'+(lit?html(e.name)+(e.description?'<small>'+html(e.description)+'</small>':''):'？？？？？？')+
      '</span><span>'+status+(canPlay?icon('next'):'')+'</span></'+el+'>'
  }).join('')||'<p class="note">'+(kind==='结局'?'暂无结局':'暂无事件')+'</p>')
}
function archivePage(){
 return '<div class="tabs archiveTabs">'+archiveTabs.map((s,i)=>'<button data-tab="'+i+'" aria-pressed="'+(tab===i)+'">'+s+'</button>').join('')+'</div>'+
   events({hits:archive.events},archiveTabs[tab],true)
}
function handoff(d){
 return '<form id="handoff">'+book.fields.map((k,i)=>'<label class="row">'+html(k)+'<input type="number" required step="1" name="s'+i+'" value="'+d.values[k]+'"></label>').join('')+
 book.events.filter(e=>e.kind==='关键事件').map((e,i)=>'<label class="row"><input type="checkbox" name="e'+i+'" '+(d.hits.has(e.id)?'checked':'')+'> '+html(e.name)+'</label>').join('')+
 '<button class="pill">确认并继续</button></form>'
}
const isTicket=p=>p.type==='视频'&&/^ticket_0[0-4]\.mp4$/.test(p.title);
const ticketTitle=p=>['四张餐券入场','抽走釜山广安里','仁川松岛中央公园','京畿道南杨州','京畿道水原行宫洞'][Number(p.title[8])]||'用餐券';
let activeChat=null,chatSpeed=1;
const inRoom=()=>activeChat!==null;
function openChat(p){
 reader.classList.add('chatting');advance.hidden=true;locked=false;
 story.scrollTop=0;
 const state=step().chat??={answers:[],cursor:0};
 activeChat=SnowChat.startChat(story,rooms[p.title],state,{
  speed:()=>chatSpeed,
  faster:()=>{chatSpeed=chatSpeed===4?1:chatSpeed*2;store()},
  menu:()=>replaying?exitReplay():drawer.showModal(),
  paused:()=>drawer.open||!cover.hidden||viewer.open||!home.hidden,
  save(changed){if(changed)trail.splice(at+1);store()},
  back,
  finish(){if(!validTap())return;advanceTo({completed:true})}
 });
 if(replaying){
  const exit=story.querySelector('[data-chat="menu"]');
  exit.innerHTML=icon('cross');exit.setAttribute('aria-label','退出回放')
 }
 if(!replaying||replaying.ending)story.querySelector('.chatTools').prepend(score.chatButton());
 store()
}
// 只保护短词。多个紧邻的词是各自独立的换行单位，不把整段标成 nowrap。
const segmenter=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter('zh-Hans',{granularity:'word'}):null;
const fixedWords=/(\{NPC\}|韩维辰|章昊|刘昇彦|成韩彬|沈泉锐|金奎彬|金地雄|Terry|Berry|Ricky|值日|收拾|喝酒|室友|釜山|洗衣房|进门|进来|进屋|出门|提着|抱着|纸箱|喘气|大包小包|要不要|会不会|有没有|是不是|不知道|为什么|怎么样|怎么了|没关系|不好意思|打招呼|坐下|吃糖|礼物|连帽卫衣|心动短信|生日快乐|意大利面|[0-9０-９]+(?:[.：:][0-9０-９]+)*(?:个人|分钟|小时|天|点|岁|条|次|张|月|日|年)?)/gu;
function prose(raw){
 const groups=[];
 function add(word){
  if(!word)return;
  const prior=groups.at(-1);
  if(prior&&(/^[、。，！：；？…）”』」》,.?!]/u.test(word)||/[（“『「《]$/u.test(prior))){
   groups[groups.length-1]+=word
  }else groups.push(word)
 }
 for(const [index,part] of String(raw).split(fixedWords).entries()){
  if(!part)continue;
  if(index%2){add(part==='{NPC}'?data().name||'第八位入住者':part);continue}
  if(segmenter)for(const item of segmenter.segment(part))add(item.segment);
  else for(const c of part)add(c)
 }
 const lengthOf=t=>Array.from(t.replace(/[\p{P}\s]/gu,'')).length;
 // 避免最后单独剩下一字或一个标点。尾部最多并入四个汉字。
 let last=groups.pop()||'';
 while(groups.length&&lengthOf(last)<3){
  const prev=groups.at(-1);
  if(/\s$|[、。，！：；？”]$/u.test(prev)||lengthOf(prev+last)>4||(prev+last).length>6)break;
  last=groups.pop()+last
 }
 groups.push(last);
 return groups.map(w=>w.length>1&&w.length<=8&&!/\s/.test(w)?'<span class="unit">'+html(w)+'</span>':html(w)).join('')
}
function letter(p){
 const heading=html(p.title||'X 介绍信');
 const parts=p.lines.map((s,i)=>'<p class="line" style="animation-delay:'+(0.22+i*.78)+'s">'+prose(s)+'</p>').join('');
 return '<article class="letterSheet"><h2>'+heading+'</h2><div class="letterBody">'+parts+'</div></article>'
}
function mailGate(p){
 const mail=book.pages[p.next],count=mail.type==='无来信'?0:mail.lines.length;
 return '<button type="button" data-open-mail class="mailGate" aria-label="轻触信封，'+count+' 条短信">'+
  '<span class="mailIcon">'+env()+'<span class="badge" data-count="'+count+'"><span>0</span></span></span>'+
  '<span class="tapHint">轻触信封</span></button>'
}
function badgeAnimation(){
 const badge=story.querySelector('.badge'),total=Number(badge.dataset.count);
 if(reduce){badge.textContent=String(total);return}
 if(!total)return;
 later(()=>{
  badge.innerHTML='<span class="flipOut" aria-hidden="true">0</span><span class="flipIn">'+total+'</span>';
  later(()=>{badge.querySelector('.flipOut')?.remove()},400)
 },580)
}
function inbox(p){
 const empty=p.type==='无来信'||!p.lines.length;
 const lines=empty?[p.lines.join('')||'今天没有收到心动短信。']:p.lines;
 return '<div class="inbox'+(empty?' empty':'')+'" aria-live="polite">'+lines.map((msg,i)=>
  '<section class="notice" style="--delay:'+(100+1120*i)+'ms"><p>'+prose(msg.replace(/^“(.*)”$/,'$1'))+'</p></section>'
 ).join('')+'</div>'
}

function display(p){
 const label=p.type==='单采'?'单采':p.type==='私信'?'Instagram 私信':p.send?'匿名心动短信':p.scene;
 const group=[p.day?'Day '+p.day:'',label].filter(Boolean).join(' · ');
 const lines=p.lines.map(s=>'<p>'+prose(s)+'</p>').join('');
 const copy='<div class="copy">'+lines+'</div>';
 const small=p.aside?'<p class="note sub">'+text(p.aside)+'</p>':'';
 let body=tag(group)+copy,ms=0;
 const byLine=(delay=0)=>p.lines.map((s,i)=>'<p class="line" style="animation-delay:'+(delay+i*.82)+'s">'+text(s)+'</p>').join('');
 switch(p.type){
  case '来信信封':body=mailGate(p);ms=reduce?0:960;break;
  case '收信':case '无来信':
   body=inbox(p);ms=reduce?0:(p.type==='无来信'?780:860+Math.max(0,p.lines.length-1)*1120);break;
  case '信件':body=letter(p);ms=reduce?0:220+p.lines.length*780;break;
  case '独屏':
   ms=reduce?0:p.lines.length*820;
   body='<div class="spot">'+byLine()+'</div>';break;
  case '信封':
   ms=reduce?0:2600+p.lines.length*490;
   body='<div class="opening">'+env('<span class="insert"><small>'+html(p.title||'EXchange')+'</small>'+p.lines.map((s,i)=>'<span style="--i:'+i+'">'+text(s)+'</span>').join('')+'</span>')+'</div>';break;
  case '贺卡':body='<div class="paper card">'+lines+'</div>';break;
  case 'EP':body='<div class="spot">'+tag('EPISODE '+p.ep)+'<p class="line">'+text(p.title)+'</p><p class="line" style="animation-delay:.82s">'+text(p.sub)+'</p></div>';ms=reduce?0:1600;break;
  case '片名':body='<svg class="word-ko logo"><use href="#logo"/></svg>';break;
  case '视频':body='<div class="film"><video muted playsinline preload="metadata" aria-label="'+html(p.title)+'"></video><button data-play hidden class="pill">点击播放</button></div>';break;
  case '私信':case '弹窗':body=tag(p.type==='私信'?label:'')+'<div class="pop '+(p.type==='弹窗'?'centered':'')+'">'+(p.type==='弹窗'?env():'')+'<h2>'+text(p.title)+'</h2>'+copy+'</div>';break;
  case '名单':body=tag('入住者名单')+'<div class="cast">'+lines+'</div><form id="npc"><input name="name" autocomplete="off" required maxlength="12" aria-label="第八位入住者姓名" placeholder="请输入他的名字" value="'+html(data().name)+'"><button>确定</button></form>';break;
  case '结算':{
   const d=data(),result=SnowBook.result(p,d);
   body=tag(p.title||'阶段结算')+copy+stats(d)+'<br>'+events(d,'关键事件')+(result?'<div class="q">'+text(result)+'</div>':'');break
  }
  case '接续':body=tag(p.title||'初始数据录入')+copy+handoff(data());break;
 }
 if(p.type==='视频' && isTicket(p)){
   body='<div class="film tickets"><div class="t-frame"><video muted playsinline preload="auto" aria-label="'+ticketTitle(p)+'"></video></div><button data-play hidden class="pill">点击播放</button></div>';
  }
 if(small)body+=small.replace('class="note sub"','class="note sub" style="animation-delay:'+ms+'ms"');
 if(p.question!==undefined){
  if(p.type==='视频')body+='<div class="after-ticket" hidden>';
  body+=(p.question?'<div class="q">'+text(p.question)+'</div>':'')+'<div class="choices">'+p.options.map((opt,i)=>'<button data-pick="'+i+'" class="choice" aria-pressed="'+(chosen===i)+'"><small>'+String(i+1).padStart(2,'0')+'</small><span>'+prose(opt.text)+'</span>'+icon('next')+'</button>').join('')+'</div>';
  if(p.send)body+='<button class="pill" id="send" '+(p.options.length&&chosen==null?'disabled':'')+'>发送</button>'
 }
 if(p.type==='视频'&&p.options.length)body+='</div>';
 return {body,ms}
}
function draw(before=false){
 stop();finished=false;const p=current();
 if(p.events.length)remember();
 score.select(SnowBook.musicAt(book,trail,at),at<lastMusicPage);
 lastMusicPage=at;
 if(p.type==='聊天室')return openChat(p);
 chosen=step().pick;
 $('#date').innerHTML=replaying?'<span class="replayLabel">回放　'+html(replaying.title)+'</span>':p.day?html(p.date)+' <i>/</i> DAY '+html(p.day):'PROLOGUE';
 const {body,ms}=display(p);
 const oldScroll=before?0:(step().scroll||0);
 story.innerHTML='<article class="scene '+(before?'before':'')+'">'+body+'</article>';
 story.scrollTop=oldScroll;
 advance.hidden=p.question!==undefined||['名单','接续','视频','来信信封'].includes(p.type);
 if(p.type==='来信信封')badgeAnimation();
 waitFor(ms);store();
 if(p.type==='视频')movie(p);
 if(p.photos){
  p.photos.forEach(loadPic);
  if(step().seen&&!before)reveal(true,oldScroll)
 }else if(!p.options.length&&book.pages[p.next]?.photos)book.pages[p.next].photos.forEach(loadPic);
 if(p.type==='名单')$('#npc').onsubmit=e=>{e.preventDefault();const name=e.target.elements.name.value.trim();if(!name||p.lines.includes(name))return toast('请换一个未使用的名字');advanceTo({name})};
 if(p.type==='接续')$('#handoff').onsubmit=e=>{
  e.preventDefault();const f=new FormData(e.target),seed={values:{},events:[]};
  book.fields.forEach((k,i)=>seed.values[k]=Number(f.get('s'+i)));
  book.events.filter(ev=>ev.kind==='关键事件').forEach((ev,i)=>{if(f.has('e'+i))seed.events.push(ev.id)});
  advanceTo({seed})
 }
}
function movie(p){
 const v=$('video'),b=$('[data-play]');activeVideo=v;
 if(p.title==='calendar.mp4')v.style.width='min(64vw,46svh,380px)';
 const film=story.querySelector('.film'),choices=story.querySelector('.after-ticket');
 if(isTicket(p))film.classList.toggle('with-options',!!choices);
 skip.hidden=false;
 function showOptions(){
  if(v!==activeVideo||!choices||!choices.hidden)return;
  v.pause();v.dataset.done='1';skip.hidden=true;b.hidden=true;choices.hidden=false;
  film.classList.add('ready');updateScroll();
 }
 skip.onclick=e=>{
   e.stopPropagation();
   if(v!==activeVideo||!validTap())return;
   if(!choices){skip.hidden=true;v.pause();advanceTo();return}
   if(Number.isFinite(v.duration)&&v.duration>0)v.currentTime=Math.max(0,v.duration-.06);
   showOptions();
 };
 const done=()=>{if(v!==activeVideo||v.dataset.done)return;skip.hidden=true;
  if(choices){showOptions();return}
v.dataset.done='1';if(!drawer.open&&cover.hidden&&validTap())advanceTo();else{b.textContent='继续';b.hidden=false}};
 v.onended=done;v.onerror=()=>{if(activeVideo!==v)return;skip.hidden=true;if(isTicket(p)){
   film.querySelector('.t-frame').innerHTML='<div class="t-fallback">'+(p.title==='ticket_00.mp4'?'仁川松岛　中央公园<br>京畿道南杨州<br>京畿道水原行宫洞<br>釜山广安里':ticketTitle(p))+'</div>';
   if(choices){showOptions();return}
  }
  b.textContent='视频未就绪，继续';b.hidden=false;v.dataset.done='1'};
 v.muted=true;v.src='./assets/video/'+encodeURIComponent(p.title);
 const run=()=>{b.hidden=true;v.play().catch(()=>{if(activeVideo===v&&!v.dataset.done)b.hidden=false})};
 b.onclick=()=>v.dataset.done?advanceTo():run();run()
}


function photoPaths(p){
 const dir='./assets-'+p.folder+'/';
 const names=[p.file,...['webp','jpg','jpeg','png','avif','JPG','JPEG','PNG','WEBP'].map(ext=>p.uid+'.'+ext)];
 return [...new Set(names)].map(file=>dir+file);
}
function source(p){return {src:p.actualSrc||'./assets-'+p.folder+'/'+p.file}}
function loadPic(p){
 if(cache.has(p))return cache.get(p);
 const paths=photoPaths(p);let pos=0;
 const result=new Promise(resolve=>{
  const img=new Image();let yielded=false;
  const finish=(ok)=>{
   if(yielded)return;yielded=true;
   if(ok){p.actualSrc=paths[pos];p.ratio=img.naturalWidth/img.naturalHeight;p.available=true}
   else{p.ratio=.75;p.available=false}
   resolve(p)
  };
  img.onload=()=>finish(true);img.onerror=()=>{
   if(yielded)return;
   if(++pos<paths.length){img.src=paths[pos];return}
   finish(false)
  };img.src=paths[pos];
  setTimeout(()=>finish(false),7000)
 });
 cache.set(p,result);return result
}
function pic(p,thumb=false){
 const {src,half}=source(p);
 const alt=html(p.uid);
 const fit=thumb&&['top','bottom'].includes(p.focus)?p.focus:'center';
 if(p.available===false)return '<span class="missing">'+alt+'</span>';
 return '<img class="actual '+(half?'duo':'')+'" '+(thumb?'loading="lazy" ':'')+'src="'+html(src)+'" alt="'+alt+'" style="object-position:'+(half||fit)+'" draggable="false">'
}
function prepareGaps(root){
 root.querySelectorAll('.actual').forEach(im=>{
  const fail=()=>{const span=document.createElement('span');span.className='missing';span.textContent=im.alt;im.replaceWith(span)};
  im.onerror=fail;if(im.complete&&!im.naturalWidth)fail()
 })
}
async function reveal(still=false,scroll=0){
 const page=current(),token=rev;
 waitFor(0);locked=true;advance.disabled=true;
 later(()=>{if(locked&&!step().seen&&!$('.reveal'))toast('照片载入中…')},750);
 const photos=await Promise.all(page.photos.map(loadPic));if(token!==rev)return;
 const two=photos.length===2,wide=photos.some(p=>p.ratio>1.1);
 const scene=$('.scene');
 const title=scene.querySelector('.tag')?.outerHTML||'';
 const tail=[...scene.querySelectorAll('.copy p')].slice(-2).map(p=>p.outerHTML).join('');
 const duration=reduce?(two ? .35 : 0):(two ? 1.45 : .69);
 const wait=duration+1;
 scene.className='scene reveal '+(still?'still ':'')+(two?'double ':'single ')+(wide?'wide':'');
 scene.style.setProperty('--wait',wait+'s');
 scene.innerHTML=title+'<div class="copy">'+tail+'</div><div class="prints">'+photos.map((p,i)=>{
  const aspect=p.ratio||.75;
  const w=Math.min(1,(two?1.24:1.21)*aspect),h=w/aspect;
  return '<button class="print" data-photo="'+i+'" style="--w:'+w+';--h:'+h+'" aria-label="查看 '+html(p.uid)+' 大图">'+pic(p)+'</button>'
 }).join('')+'</div>'+cap(photos[0]);
 prepareGaps(scene);
 story.scrollTop=still?scroll:0;
 if(!two)scene.style.setProperty('--oneH',Math.min(1.21,1/photos[0].ratio)+.4);
 const mark=()=>{
  step().seen=true;
  const visible=new Set(step().visible||[]);
  for(const p of photos)if(p.available)visible.add(p.uid);
  if(visible.size===photos.length)delete step().visible;
  else step().visible=[...visible];
  remember();store();updateScroll()
 };
 if(!still){
   later(mark,duration*1000+12);
   waitFor((wait+(reduce?.12:.69))*1000)
 }else{mark();waitFor(0)}
}
$('#prev').onclick=back;
advance.onclick=()=>{if(story.querySelector('.before')&&step().seen&&story.scrollHeight-story.scrollTop-story.clientHeight<4){if(validTap())reveal();return}advanceTo()};
let down=null;
reader.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY,Date.now(),story.scrollTop]});
reader.onclick=e=>{
 if(inRoom())return;
 const b=e.target.closest('button');
 if(b){
  const d=b.dataset;
  if(d.openMail!=null)return advanceTo();
  if(d.photo!=null&&step().seen&&!locked)return light(current().photos,Number(d.photo));
  if(d.go)return openPanel(d.go,false);
  if(d.home!=null)return returnHome();
  if(d.pick!=null){
   if(!validTap())return;
   const i=Number(d.pick);
   if(current().send){
    chosen=i;story.querySelectorAll('.choice').forEach((el,j)=>el.setAttribute('aria-pressed',i===j));$('#send').disabled=false
   }else advanceTo({pick:i})
  }
  if(b.id==='send')advanceTo(chosen==null?{sent:true}:{sent:true,pick:chosen});
  return
 }
 if(e.target.closest('header,form,input,video,textarea')||getSelection()?.toString()||advance.hidden||locked)return;
 if(down&&(Math.hypot(e.clientX-down[0],e.clientY-down[1])>12||Date.now()-down[2]>450||Math.abs(story.scrollTop-down[3])>8))return;
 advance.click()
};
$('#menu').onclick=()=>replaying?exitReplay():drawer.showModal();
$('#close').onclick=()=>drawer.close();
$('#drawer nav').innerHTML=actions.map((a,i)=>'<button class="navrow" data-page="'+pages[i]+'">'+a+icon('next')+'</button>').join('')+
 '<button class="navrow homeLink" data-page="home">返回标题页'+icon('next')+'</button>';
drawer.onclick=e=>{
 if(e.clientX<drawer.getBoundingClientRect().left&&e.target===drawer)return drawer.close();
 const btn=e.target.closest('[data-page]');
 if(btn){drawer.close();if(btn.dataset.page==='home')return returnHome();openPanel(btn.dataset.page,true)}
}
function openPanel(type,fromMenu){
 mode=type;menuOrigin=fromMenu;openGroup='';
 if(mode==='data')tab=2;
 reader.style.visibility='hidden';reader.inert=true;cover.hidden=false;renderPanel()
}
function closePanel(menu=false){
 if(fromTitle())return renderHome();
 cover.hidden=true;reader.style.visibility='';reader.inert=false;mode='';openGroup='';
 if(menu&&menuOrigin)drawer.showModal();
 updateScroll()
}
function renderPanel(){
 let markup='',title=actions[pages.indexOf(mode)];
 if(mode==='route')markup=routePage();
 if(mode==='settings')markup=settings();
 if(mode==='data')markup=dataPage();
 if(mode==='collection'){title='事件 / 结局';markup=archivePage()}
 if(mode==='memories'){title=openGroup||'相册';markup=photosPage()}
 if(mode==='gallery'){title=openGroup||title;markup=photosPage()}
 cover.innerHTML='<div class="sheethead"><button data-act="return" aria-label="返回">'+icon('back')+'</button><h1>'+title+'</h1><button aria-label="'+(fromTitle()?'返回标题页':'回到正文')+'" data-act="exit">'+icon('cross')+'</button></div><div class="sheetbody"><div class="sheet">'+markup+'</div></div>';
 prepareGaps(cover);
 if(mode==='route')requestAnimationFrame(()=>(cover.querySelector('.current')||cover.querySelector('.activeDay .dayHead'))?.scrollIntoView({block:'nearest'}))
}
// 历史保留完整页序。路线仅提供已走到的日期入口和选择页。
function routePage(){
 const groups=new Map();
 let total=0;
 trail.forEach((s,i)=>{
  const p=SnowBook.pageAt(book,trail,i);
  if(!p.day)return;
  if(!groups.has(p.day))groups.set(p.day,{date:p.date,start:i,nodes:[]});
  const group=groups.get(p.day),chat=p.type==='聊天室';
  if(chat){
   // 不暴露尚未遇到的问题或隐藏分支。整段对话只保留一个入口。
   if(!s.chat||(!s.chat.answers.length&&SnowChat.chatPlan(rooms[p.title],[])[s.chat.cursor]?.kind!=='ask'))return
  }else if(!p.options.length)return;
  const label=chat?'X 聊天室':p.question||p.scene||p.title||'选择';
  const choice=p.options[s.pick]?.text;
  const currentStep=at===i;
  const caption=choice?'<span class="routeLabel">'+text(label)+'</span><span class="routePick">'+text(choice)+'</span>':'<span class="routePick">'+text(label)+'</span>';
  group.nodes.push('<button class="node'+(currentStep?' current':'')+'" data-node="'+i+'"'+(currentStep?' aria-current="step"':'')+'><span class="routeText">'+caption+'</span>'+(currentStep?'<small>当前</small>':icon('next'))+'</button>');
  total++
 });
 if(!groups.size)return '<p class="note">进入 DAY 1 后，这里会记录每天的选择。</p>';
 return '<div class="eyebrow"><span>已走过 '+groups.size+' 天</span><span>'+total+' 个选择页</span></div>'+
 [...groups].map(([day,g])=>{
  const dayName='DAY '+html(day),open=day===current().day;
  const entry='<button class="dayJump" data-node="'+g.start+'" aria-label="回到 '+dayName+' 开头"'+(at===g.start?' aria-current="step"':'')+'>'+dayName+'<span class="meta">'+html(g.date)+'</span>'+icon('replay')+'</button>';
  const toggle=g.nodes.length?'<button class="dayFold" aria-label="展开或收起 '+dayName+' 的选择" aria-expanded="'+open+'" aria-controls="route-'+g.start+'" data-fold="'+g.start+'">'+icon('next')+'</button>':'';
  return '<section class="routeDay'+(open?' activeDay':'')+'"><div class="dayHead">'+entry+toggle+'</div><div class="track" id="route-'+g.start+'"'+(open&&g.nodes.length?'':' hidden')+'>'+g.nodes.join('')+'</div></section>'
 }).join('')
}
const folderId=title=>title===folders[0]?'memories':'now';
const slotsFor=title=>mode==='memories'?archive.list(folderId(title)):data().album.filter(p=>p.folder===folderId(title));
const picsFor=title=>slotsFor(title).filter(p=>mode!=='memories'||archive.photos.has(p.uid));
function photosPage(){
 const global=mode==='memories',originalMode=mode;
 const count=(title,set)=>set.length+(global?' / '+slotsFor(title).length:'')+' 张';
 for(const title of (openGroup?[openGroup]:folders))for(const p of picsFor(title))if(!cache.has(p)){
  loadPic(p).then(()=>{if(mode===originalMode&&!cover.hidden){const old=$('.sheetbody')?.scrollTop||0;renderPanel();if($('.sheetbody'))$('.sheetbody').scrollTop=old}})
 }
 if(!openGroup)return folders.map(title=>{
  const set=picsFor(title),picks=book.covers[folderId(title)];
  const fronts=picks.length?picks.map(uid=>set.find(p=>p.uid===uid)).filter(Boolean):set.slice(0,2);
  return '<button class="folder" data-album="'+title+'"><span class="folderart">'+fronts.map(p=>pic(p,true)).join('')+'</span><span>'+title+'<span class="count">'+count(title,set)+'</span></span>'+icon('next')+'</button>'
 }).join('');
 const slots=slotsFor(openGroup),photos=picsFor(openGroup);
 if(!slots.length)return '<p class="note">暂时没有照片</p>';
 let idx=0;
 return '<div class="eyebrow"><span>'+(global?'已解锁':'已收录')+'</span><span>'+count(openGroup,photos)+'</span></div><div class="grid">'+slots.map(p=>{
  if(global&&!archive.photos.has(p.uid))return '<div class="thumb unseen" aria-label="未解锁">??</div>';
  return '<button class="thumb" data-photo="'+(idx++)+'" aria-label="查看 '+html(p.uid)+'">'+pic(p,true)+'</button>'
 }).join('')+'</div>'
}
function dataPage(){
 const d=data();
 let body='<div class="tabs">'+labels.map((s,i)=>'<button data-tab="'+i+'" aria-pressed="'+(tab===i)+'">'+s+'</button>').join('')+'</div>';
 if(tab===0)body+=stats(d);
 else if(tab===1)body+=d.changes.map(c=>'<div class="row">'+html(c.date)+'　'+text(c.what)+'<span>'+html(c.key)+' '+(c.delta>=0?'+':'')+c.delta+'</span></div>').join('')||'<p class="note">暂无变化</p>';
 else body+=events(d,labels[tab]);
 return body
}
function settings(){
 return '<div class="setting">正文字号<div class="switches">'+['小','中','大'].map((s,i)=>'<button data-size="'+i+'" aria-pressed="'+(scale===i)+'">'+s+'</button>').join('')+'</div></div><div class="copy" style="margin:2em auto">“给我看看吧。”</div><button class="navrow" data-act="home">返回封面'+icon('next')+'</button><button class="navrow" data-act="reset">重新开始'+icon('next')+'</button>'
}
function panelBack(){if(openGroup){openGroup='';renderPanel()}else closePanel(true)}
cover.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const d=b.dataset;
 if(d.act==='return')return panelBack();
 if(d.act==='exit')return closePanel();
 if(d.act==='home'){closePanel();return returnHome()}
 if(d.replay)return beginReplay(d.replay);
 if(d.act==='reset'){if(confirm('重新开始本次故事？封面收藏会保留。')){closePanel();start(true)}return}
 if(d.fold!=null){
  const list=cover.querySelector('#route-'+d.fold);
  list.hidden=!list.hidden;b.setAttribute('aria-expanded',String(!list.hidden));return
 }
 if(d.node!=null){closePanel();at=Number(d.node);draw();return}
 if(d.album){openGroup=d.album;return renderPanel()}
 if(d.tab!=null){tab=Number(d.tab);renderPanel();return}
 if(d.photo!=null)return light(picsFor(openGroup),Number(d.photo));
 if(d.size!=null){setScale(Number(d.size));store();renderPanel()}
}
function light(list,n){
 album=list;photoIndex=n;
 viewer.innerHTML='<div class="lightbar"><span class="meta" id="counter"></span><button aria-label="关闭大图" data-close>'+icon('cross')+'</button></div><div class="lightframe"><div class="layers"></div>'+(list.length>1?'<button class="left" data-delta="-1" aria-label="上一张">'+icon('back')+'</button><button class="right" data-delta="1" aria-label="下一张">'+icon('next')+'</button>':'')+'</div><div id="bigcap"></div>';
 viewer.showModal();slide(0)
}
let version=0;
async function slide(delta){
 const v=++version;
 photoIndex=(photoIndex+delta+album.length)%album.length;
 const p=album[photoIndex];await loadPic(p);
 if(v!==version||!viewer.open)return;
 const el=document.createElement('div');el.className='photoLayer';el.innerHTML=pic(p);
 const layer=viewer.querySelector('.layers');layer.append(el);
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(v!==version){el.remove();return}
  [...layer.children].forEach(c=>{if(c!==el){c.classList.remove('on');setTimeout(()=>c.remove(),380)}});
  el.classList.add('on')
 }));
 $('#counter').textContent=String(photoIndex+1).padStart(2,'0')+' / '+String(album.length).padStart(2,'0');
 $('#bigcap').innerHTML=cap(p);
 if(album.length>1)loadPic(album[(photoIndex+1)%album.length])
}
let touch=null,swiped=-500;
viewer.addEventListener('touchstart',e=>touch=e.touches[0].clientX,{passive:true});
viewer.addEventListener('touchend',e=>{
 const dx=e.changedTouches[0].clientX-touch;
 if(Math.abs(dx)>40){slide(dx<0?1:-1);swiped=performance.now()}
},{passive:true});
viewer.onclick=e=>{
 if(performance.now()-swiped<300)return;
 const b=e.target.closest('button');
 if(b?.dataset.delta)slide(Number(b.dataset.delta));else if(!e.target.closest('.lightframe'))viewer.close()
};
window.addEventListener('keydown',e=>{
 if(drawer.open||e.target.closest('input,textarea,form')||!home.hidden)return;
 if(viewer.open){if(e.key==='ArrowRight')slide(1);if(e.key==='ArrowLeft')slide(-1);return}
 if(!cover.hidden){if(e.key==='Escape'){e.preventDefault();panelBack()}return}
 if(replaying&&e.key==='Escape')return exitReplay();
 if(inRoom()){if(e.key==='ArrowLeft')activeChat.rewind();return}
 if(e.key==='ArrowLeft')back();
 if((e.key==='ArrowRight'||(e.code==='Space'&&!e.target.closest('button')))&&!advance.hidden){e.preventDefault();advance.click()}
});

loadFile('main');
