/* 《融雪时刻最冷》稿件读取与当前路线计算。零依赖。 */
'use strict';
const SnowBook=(()=>{
const numbers=s=>s.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65248));
const parts=s=>s.split(/[｜|]/).map(t=>t.trim());
const safeName=s=>s&&s.length<51&&!['__proto__','constructor','prototype'].includes(s);
function parse(source){
 const pages=[],names=new Map(),events=new Map(),fields=new Set(),media=new Map(),errors=[],pending=[],covers={now:[],memories:[]};
 let pendingMusic='',day='',date='',scene='',ep='',page=null,n=0,isDemo=false;
 const fail=t=>errors.push('第 '+n+' 行　'+t);
 const fresh=()=>({day,date,scene,ep,type:'正文',lines:[],options:[],events:[],points:[],labels:[],line:n});
 const flush=()=>{
   if(!page)return;
   if(page.question!==undefined&&!page.options.length&&!page.send)fail('选项后需要写选项文字和目标分支');
   if(page.photos&&(page.question!==undefined||page.type!=='正文'))fail('照片请放在普通正文页的末尾，与特殊页面分开');
   if(!page.lines.length&&!page.options.length&&!page.send&&!page.photos&&page.type==='正文'&&!page.events.length&&!page.points.length){page=null;return}
   page.id=pages.length;
   if(pendingMusic){page.music=pendingMusic;pendingMusic=''}
   for(const key of pending.splice(0)){
     if(names.has(key))fail('重复的分支名「'+key+'」');
     else names.set(key,page.id);
     page.labels.push(key)
   }
   pages.push(page);page=null
 };
 const use=()=>page||(page=fresh());
 const point=(text)=>{
  const m=numbers(text).match(/^(.+?)\s*([+-]\d+)$/);
  if(!m||!safeName(m[1].trim())){fail('数值写作「心动+1」或「心动-1」');return []}
  fields.add(m[1].trim());return [m[1].trim(),Number(m[2])]
 };
 function newSection(type,title){flush();page=fresh();page.type=type;page.title=title||''}
 const raw=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
 for(let line of raw){
  ++n;line=line.trim();if(!line||line.startsWith('//'))continue;
  const m=line.match(/^【([^】]+)】(.*)$/);
  if(!m){
   if(page&&(page.question!==undefined||page.send)){
    const [form,...mods]=parts(line.replace(/^\s*\d+\s*[、.．)）]\s*/,''));
    const [text,target]=form.split(/\s*(?:→|->|=>)\s*/);
    if(!text||!target){fail('选项用「内容 → 分支名」');continue}
    const requireLabel=mods.find(v=>v.startsWith('到过='));
    page.options.push({text,target,when:requireLabel?.slice(3),points:mods.filter(v=>v&&v!==requireLabel).map(point),line:n})
   }else use().lines.push(line);
   continue
  }
  let [key,...args]=parts(m[1]),tail=m[2].trim();
  if(/^day\s*\d+$/i.test(key)){args.unshift(key.match(/\d+/)[0]);key='DAY'}
  key=key.replace(/^day$/i,'DAY').replace(/^ep$/i,'EP');
  const a=args[0]||'',b=args[1]||'',c=args[2]||'';
  if(['DAY','场景','分支','汇合','节点','跳转','视频','关键事件','额外事件','数值','照片','EP'].includes(key)&&!a)fail(key+' 缺少内容');
  switch(key){
   case '试读':isDemo=true;break;
   case '封面图':{
    const folder=a.includes('回忆')?'memories':'now';
    covers[folder]=b.toLowerCase().split(/[、，, ]+/).filter(Boolean).slice(0,2);break
   }
   case '承接数值':for(const k of args)if(safeName(k))fields.add(k);else fail('承接数值名称不正确');break;
   case '承接事件':for(const name of args){const id='关键事件·'+name;events.set(id,{kind:'关键事件',id,name})}break;
   case '判定':{
    if(!page||page.type!=='结算'){fail('判定需要放在结算页内');break}
    const has=parts(m[1]).slice(2).map(rule=>{
     const q=rule.match(/^(.+?)\s*(?:>=|≥)\s*(-?\d+)$/);
     if(q){fields.add(q[1].trim());return {field:q[1].trim(),value:+q[2]}}
     return {event:'关键事件·'+rule}
    });
    (page.checks||=[]).push({label:a,has});break
   }
   case '音乐':{
    // 音乐是页面元数据，不单独生成一页，也不把文件名放进台词。
    // 可写在页标题之前，或写在空的【独屏】等页标题之后、首行文字之前。
    if(page&&(page.lines.length||page.options.length||page.photos||page.send||page.type==='视频'||page.type==='聊天室'))flush();
    const valid=/^[^/\\\x00-\x1f]+\.mp3$/i.test(a);
    pendingMusic=valid||a==='渐弱'?a:'停止';
    tail='';break
   }
   case '切页':flush();break;
   case 'DAY':flush();day=a;date=b;scene='';break;
   case 'EP':ep=a;newSection('EP',b);page.sub=c;break;
   case '场景':flush();scene=a;break;
   case '分支':case '汇合':case '节点':flush();pending.push(a);break;
   case '若到过':
    if(!page||!a||!b)fail('若到过需在页末指定已到过的节点和目标节点');
    else (page.rules||=[]).push({when:a,target:b});
    break;
   case '重读信件':
    if(!a)fail('缺少原信节点');
    newSection('信件','');page.recall=args;break;
   case '聊天室':
    if(!/^[a-zA-Z0-9_-]+$/.test(a))fail('请指定聊天室配置名');
    newSection('聊天室',a);break;
   case '跳转':if(!page)fail('跳转应在目标页末尾、切页之前');else {page.jump=a;flush()}break;
   case '结束':if(!page){if(pages.length)pages.at(-1).end=true;else fail('结束前缺少页面')}else{page.end=true;flush()}break;
   case '独屏':case '字幕':case '单独呈现':newSection('独屏','');if(a)page.lines.push(a);break;
   case '收信':case '无来信':
    newSection('来信信封','心动短信');flush();newSection(key,a);break;
   case '正文':case '信封':case '信件':case '贺卡':case '私信':case '弹窗':case '单采':case '名单':case '结算':case '接续':case '片名':
    newSection(key,a);break;
   case '视频':
    if(!/^[a-zA-Z0-9_.-]+\.mp4$/i.test(a))fail('视频需使用英文、数字、点或下划线命名的 MP4 文件');
    newSection(key,a);break;
   case '小字':use().aside=a||tail;tail='';break;
   case '选项':case '短信':
    if(use().photos||page.question!==undefined)flush();
    use().question=a||tail||'';page.send=key==='短信';tail='';break;
   case '照片':{
    if(page&&(page.photos||page.question!==undefined))flush();
    const ids=a.split(/[、，,\s]+/).filter(Boolean);
    if(!ids.length||ids.length>2)fail('每组写 1 或 2 个照片编号');
    const bin=b||'现在';
    if(!['回忆','与 X 有关的回忆','现在','仅正文'].includes(bin))fail('相册请选择 回忆、现在 或 仅正文');
    const items=ids.map(id=>{
      const name=id.toLowerCase();
      if(!/^day\d{1,3}\.\d{1,3}(\.(webp|jpe?g|png|avif))?$/.test(name))fail('照片编号示例为 day02.01 或 day02.01.jpg');
      const uid=name.replace(/\.(webp|jpe?g|png|avif)$/,'');
      const folder=bin.includes('回忆')?'memories':'now';
      const file=/[a-z]$/.test(name)?name:name+'.webp';
      const prev=media.get(uid);
      if(prev){
       if(prev.folder!==folder||prev.file!==file)fail('同一编号重复使用时，请保持目录和扩展名一致，或用另一个编号');
       return prev
      }
      const p={uid,folder,file,date,caption:c||tail,collect:bin!=='仅正文',focus:args[3]||'center'};
      media.set(uid,p);return p
    });
    use().photos=items;tail='';break
   }
   case '数值':use().points.push(...args.map(point));break;
   case '额外事件':case '关键事件':{
     if(!safeName(a)){fail('事件名无效');break}
     let when=null;
     if(b){
      const match=b.match(/^(.+?)\s*(?:>=|≥)\s*(-?\d+)$/);
      if(!match||!safeName(match[1].trim())){fail('触发条件示例为 心动>=2');break}
      when=[match[1].trim(),+match[2]];fields.add(when[0]);
     }
     const id=key+'·'+a;
     const ev={id,name:a,kind:key,when};events.set(id,ev);use().events.push(ev);break
   }
   default:use().lines.push(line);tail='';
  }
  if(tail)use().lines.push(tail)
 }
 flush();
 if(pending.length)fail('分支「'+pending.join('、')+'」还没有内容');
 if(!pages.length)fail('还没有可读的正文');
 for(const p of pages){
  const resolveName=label=>{
   if(!names.has(label))errors.push('第 '+p.line+' 行　找不到节点「'+label+'」');
   return names.get(label)
  };
  if(p.recall){
   p.letterIds=p.recall.map(resolveName);
   if(p.letterIds.some(id=>pages[id]?.type!=='信件'||id>=p.id))errors.push('第 '+p.line+' 行　重读需要指向前面的信件')
  }
  for(const r of p.rules||[]){r.id=resolveName(r.when);r.next=resolveName(r.target)}
  if(p.jump&&p.options.length)errors.push('第 '+p.line+' 行　选项页不能同时跳转，请在每项后写目标。');
  if(p.jump&&!names.has(p.jump))errors.push('第 '+p.line+' 行　找不到「'+p.jump+'」');
  p.next=p.end?null:p.jump?names.get(p.jump):(p.id+1<pages.length?p.id+1:null);
  for(const item of p.options){
   if(!names.has(item.target))errors.push('第 '+item.line+' 行　找不到「'+item.target+'」');
   if(item.when!==undefined){item.id=resolveName(item.when);p.filtered=true}
   item.next=names.get(item.target)
  }
 }
 // 无法抵达的页面通常来自分支名笔误，保留原稿供作者校对。
 if(errors.length)throw new Error(errors.slice(0,8).join('\n'));
 // 仅调整配乐或注释不改变正文存档。保留正文的原始标点、空行和换行。
 source=raw.filter(s=>!/^\s*(?:\/\/|【音乐[｜|])/.test(s)).join('\n');
 let hash=2166136261;
 for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619);
 return {pages,covers,events:[...events.values()],photos:[...media.values()],fields:[...fields],demo:isDemo,key:'snow-reader-v1-'+(hash>>>0).toString(36)}
}
// 只用当前游标之前的路径求值。回退改选时，旧分支不能改变信件、选项和去向。
function pageAt(book,trail,at=trail.length-1){
 const page=book.pages[trail[at].id];
 if(!page)throw new Error('此存档的页面不在当前稿件中');
 if(!page.letterIds&&!page.filtered&&!page.rules)return page;
 const result={...page};
 const prior=new Set(trail.slice(0,at).map(x=>x.id));
 if(page.letterIds){
  const original=book.pages[page.letterIds.find(id=>prior.has(id))];
  if(!original)throw new Error('这条路线没有已选的介绍信');
  result.title=original.title;result.lines=original.lines;
 }
 if(page.filtered)result.options=page.options.filter(item=>item.when===undefined||prior.has(item.id));
 const jump=page.rules?.find(r=>prior.has(r.id));
 if(jump)result.next=jump.next;
 return result
}
function walk(book,trail,through=trail.length-1){
 const values=Object.create(null),hits=new Set(),album=new Map(),changes=[];
 for(const f of book.fields)values[f]=0;
 let name='';
 for(let i=0;i<=through;i++){
  const step=trail[i],page=pageAt(book,trail,i);
  if(!page)throw new Error('此存档的页面不在当前稿件中');
  if(step.name)name=step.name;
  if(step.seed){
   for(const f of book.fields)values[f]=Number(step.seed.values[f]||0);
   for(const event of step.seed.events)hits.add(event)
  }
  const opt=page.options[step.pick];
  for(const [key,delta] of [...page.points,...opt?.points||[]]){
   values[key]=(values[key]||0)+delta;
   changes.push({day:page.day,date:page.date,what:opt?.text||page.scene||page.title||page.type,key,delta})
  }
  for(const e of page.events)if(!e.when||values[e.when[0]]>=e.when[1])hits.add(e.id);
  if(step.seen&&page.photos)for(const p of page.photos)if(p.collect)album.set(p.uid,p)
 }
 return {values,hits,album:[...album.values()],changes,name}
}
function follow(book,history,at,edit={}){
 const step=history[at],p=pageAt(book,history,at);
 const target=p.options.length?p.options[edit.pick]?.next:p.next;
 if(p.options.length&&target==null)throw new Error('请先选择一项');
 const changed=Object.keys(edit).some(k=>JSON.stringify(edit[k])!==JSON.stringify(step[k]));
 const route=changed?history.slice(0,at+1):history.slice();
 route[at]={...step,...edit};
 if(target==null)return {history:route,at,end:true};
 if(route[at+1]?.id!==target)route.splice(at+1,route.length,{id:target});
 return {history:route,at:at+1,end:false}
}
function result(p,d){
 return (p.checks||[]).find(r=>r.has.every(t=>t.event?d.hits.has(t.event):d.values[t.field]>=t.value))?.label||''
}
// 仅查询玩家实际走过的路线，跳过的分支与回溯游标之后的音乐均不生效。
function musicAt(book,trail,at=trail.length-1){
 for(let i=at;i>=0;i--){
  const page=book.pages[trail[i].id];
  if(page.music)return {key:i+':'+page.id,command:page.music};
 }
 return null
}
return {parse,pageAt,walk,follow,result,musicAt}
})();
if(typeof module!=='undefined')module.exports=SnowBook;
