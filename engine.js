/* 《融雪时刻最冷》稿件读取与当前路线计算。零依赖。 */
'use strict';
const SnowBook=(()=>{
const numbers=s=>s.replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248));
const parts=s=>s.split(/[｜|]/).map(t=>t.trim());
const safeName=s=>s&&s.length<51&&!['__proto__','constructor','prototype'].includes(s);
const passes=(rules,d)=>rules.every(r=>r.group?r.group.filter(id=>d.hits.has(id)).length>=r.need:r.event?d.hits.has(r.event):d.values[r.field]>=r.value);
// 同一天的正文与相册复用载入结果，另一触发日有自己的图注日期。
const datedPhotos=new WeakMap();
function photoOn(pic,date){
 if(!datedPhotos.has(pic))datedPhotos.set(pic,new Map());
 const variants=datedPhotos.get(pic);
 if(!variants.has(date))variants.set(date,{...pic,date});
 return variants.get(date)
}
function parse(source){
 const pages=[],names=new Map(),events=new Map(),fields=new Set(),media=new Map(),errors=[],pending=[],covers={now:[],memories:[]};
 const extras=new Map(),references=[],spans=[];
 let volume='part1',segment=null;
 let block=null,definitions=false;
 let pendingMusic='',day='',date='',scene='',ep='',page=null,n=0,isDemo=false;
 const fail=t=>errors.push('第 '+n+' 行　'+t);
 function register(kind,name,code='',description=''){
   if(!safeName(name))fail('请填写事件或结局名称');
   const id=kind+'·'+(code||name);
   if(!events.has(id))events.set(id,{id,kind,name,code,description});
   const record=events.get(id);
   if(record.name!==name)fail('编号 '+code+' 已用于「'+record.name+'」');
   return record
 }
 function endingRule(raw){
   const m=numbers(raw).match(/^(全部达成|任意达成)[=＝](.+)$/);
   if(!m){
     if(/^关键(事件)?[=＝]K\d+$/.test(raw))return condition(raw);
     fail('结局只按指定关键事件判定，请写 全部达成=K01,K02 或 任意达成=K01,K02,K04:2');return {}
   }
   const [list,count,...other]=m[2].split(/[:：]/),codes=list.split(/[,，、]/).map(t=>t.trim());
   const need=m[1]==='全部达成'?codes.length:Number(count);
   if(codes.some(k=>!/^K\d+$/.test(k))||new Set(codes).size!==codes.length||other.length||
     (m[1]==='全部达成'&&count!==undefined)||!Number.isInteger(need)||need<1||need>codes.length)
     fail('请核对关键事件编号及所需个数，编号不能重复');
   const group=codes.map(code=>'关键事件·'+code);
   group.forEach(event=>references.push({event,line:n}));
   return {group,need}
 }
 function seal(){
   segment.last=pages.length-1;
   if(segment.first>segment.last)fail('回放或结局需要正文');
   else spans.push(segment);
   segment=null
 }
 // 事件触发条件。结局使用独立的 endingRule。
 function condition(raw){
   const match=numbers(raw).match(/^(.+?)\s*(?:[>＞][=＝]|≥)\s*(-?\d+)$/);
   if(match&&safeName(match[1].trim())){
    const field=match[1].trim();fields.add(field);
    return {field,value:Number(match[2])}
   }
   const key=raw.match(/^关键(?:事件)?[=＝](.+)$/);
   const name=key?key[1].trim():'';
   if(!safeName(name)||/[<>＞＜≥≤=＝]/.test(name))fail('条件示例为 章昊的好感>=5 或 关键=生日约会');
   const event='关键事件·'+name;
   const test={event};references.push({event,line:n,test});
   return test
 }
 const fresh=()=>({day,date,scene,ep,type:'正文',lines:[],options:[],events:[],points:[],labels:[],line:n});
 const flush=()=>{
   if(!page)return;
   if(block&&['独屏','单采'].includes(page.type)&&!page.lines.length&&!page.aside&&
      !page.options.length&&page.question===undefined&&!page.photos&&!page.points.length&&!page.events.length){
     page=null;return
   }
   if(page.question!==undefined&&!page.options.length&&!page.send)fail('选项后需要写选项文字和目标分支');
   if(page.photos&&(page.question!==undefined||page.type!=='正文'))fail('照片请放在普通正文页的末尾，与特殊页面分开');
   if(!page.lines.length&&!page.options.length&&!page.send&&!page.photos&&page.type==='正文'&&!page.events.length&&!page.points.length){page=null;return}
   page.id=pages.length;
   if(block){
     page.extra=block.name;
     if(block.first===null){
       block.first=page.id;
       page.events.unshift(...block.records)
     }
   }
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
  if(definitions&&!block&&!/^【隐藏剧情[｜|]/.test(line)){
    fail('隐藏定义区只能写【隐藏剧情｜名称】或注释，请将正文放回【结束】前');continue
  }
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
  if(block&&['DAY','EP','结束','触发','结局判定','结局','事件回放开始','事件回放结束'].includes(key)){
    fail('隐藏剧情中不能使用【'+key+'】，请用【隐藏结束】收尾');continue
  }
  if(['DAY','场景','分支','汇合','节点','跳转','视频','关键事件','额外事件','数值','照片','EP'].includes(key)&&!a)fail(key+' 缺少内容');
  switch(key){
   case '作品':
    if(pages.length||page||!/^[-a-zA-Z0-9_]+$/.test(a))fail('作品编号应放在开头，使用英文、数字、下划线或短横线');
    else volume=a;
    break;
   case '事件回放开始':
    flush();
    if(segment||!a||tail)fail('请指定事件编号，回放范围不可嵌套');
    else segment={ref:a,first:pages.length,line:n};
    break;
   case '事件回放结束':
    flush();
    if(!segment?.ref||tail)fail('请检查对应的【事件回放开始】');
    else seal();
    break;
   case '结局':
    flush();
    if(segment||!safeName(a)||!b||tail)fail('请用【结局｜编号｜名称】，各段以【结束】收尾');
    else {
      segment={first:pages.length,ending:true,records:[register('结局',b,a,c)],line:n};
      pending.push(a);scene='';
    }
    break;
   case '触发':{
    // 把检测点挂在当前页末，保留原本的跳转或选项去向，不生成空白页。
    flush();
    const p=pages.at(-1);
    if(!p||pending.length||pendingMusic||p.end||!safeName(a)||args.length!==1||tail)
      fail('请把【触发｜名称】单独放在正文页末、下一页之前');
    else if(p.trigger||p.endings)fail('同页请只安排一个触发位置，结局判定另起一页');
    else p.trigger={name:a,line:n};
    break
   }
   case '隐藏剧情':{
    if(block){fail('先用【隐藏结束】收束上一段');break}
    flush();
    if(!definitions&&(!pages.at(-1)?.end||pending.length||pendingMusic))fail('隐藏剧情定义请放在全文【结束】之后');
    if(!safeName(a)||extras.has(a)||tail)fail('隐藏剧情需要唯一名称，正文另起一行');
    definitions=true;day=date=scene=ep='';
    const extraCodes=args.slice(1).filter(v=>/^E\d+$/.test(v));
    const description=args.find(v=>v.startsWith('说明='))?.slice(3)||'';
    if(extraCodes.length>1)fail('每段只用一个 E 编号');
    block={name:a,first:null,records:[register('额外事件',a,extraCodes[0],description)],rules:[]};
    for(const arg of args.slice(1)){
      if(/^E\d+$/.test(arg)||arg.startsWith('说明='))continue;
      if(arg==='关键'||/^K\d+$/.test(arg)){
        if(block.records.length>1)fail('重复的关键标记');
        else block.records.push(register('关键事件',a,arg==='关键'?'':arg,description));
        continue
      }
      const span=numbers(arg).match(/^day\s*(\d+)(?:\s*[-~～至—]\s*(?:day\s*)?(\d+))?$/i);
      if(span){
        if(block.range)fail('每个隐藏剧情只能指定一个时间范围');
        const from=Number(span[1]),to=Number(span[2]||span[1]);
        if(from<1||to<from)fail('时间范围示例为 DAY6-7');
        block.range={from,to};continue
      }
      block.rules.push(condition(arg))
    }
    extras.set(a,block);break
   }
   case '隐藏结束':
    if(!block){fail('找不到对应的隐藏剧情');break}
    flush();
    if(pending.length||pendingMusic||tail)fail('隐藏剧情结尾有未使用的节点、音乐或文字');
    if(block.first!==null){
      pages.at(-1).returnToStory=true;
      spans.push({first:block.first,last:pages.length-1,records:block.records,line:n})
    }
    block=null;break;
   case '返回正文':
    if(!block||!page||page.options.length)fail('【返回正文】放在隐藏剧情分支最后一页末尾');
    else{page.returnToStory=true;flush()}
    break;
   case '结局判定':
    if(!page||page.options.length||!safeName(a)||!b||tail)fail('请在判定页正文后写【结局判定｜目标节点｜条件】');
    else {
      const criteria=args.slice(1).filter(x=>x!=='完美');
      if(!criteria.length)fail('请指定结局需要的关键事件');
      (page.endings||=[]).push({target:a,perfect:args.includes('完美')||a==='完美结局',has:criteria.map(endingRule)})
    }
    break;
   case '试读':isDemo=true;break;
   case '封面图':{
    const folder=a.includes('回忆')?'memories':'now';
    covers[folder]=b.toLowerCase().split(/[、，, ]+/).filter(Boolean).slice(0,2);break
   }
   case '承接数值':for(const k of args)if(safeName(k))fields.add(k);else fail('承接数值名称不正确');break;
   case '承接事件':for(const name of args){const id='关键事件·'+name;events.set(id,{kind:'关键事件',id,name})}break;
   case '判定':{
    if(!page||page.type!=='结算'||!a||!b){fail('判定需要放在结算页内并指定名称和关键事件');break}
    const has=args.slice(1).map(endingRule);
    (page.checks||=[]).push({label:a,has});page.checks.sort((x,y)=>Number(y.label==='完美结局')-Number(x.label==='完美结局'));break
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
    if(!/^[a-zA-Z0-9_-]+(?:\.txt)?$/.test(a))fail('请指定聊天室配置名');
    newSection('聊天室',a);break;
   case '跳转':
    if(page){page.jump=a;flush()}
    else if(!pending.length&&pages.at(-1)?.trigger&&!pages.at(-1).jump)pages.at(-1).jump=a;
    else fail('跳转应在目标页末尾、切页之前');
    break;
   case '结束':
    flush();
    if(!pages.length)fail('结束前缺少页面');
    else pages.at(-1).end=true;
    if(segment?.ending)seal();
    else if(segment)fail('请先用【事件回放结束】收尾');
    break;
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
     const coded=/^[KE]\d+$/.test(a);
     if(coded&&a[0]!== (key==='关键事件'?'K':'E'))fail('关键事件用 K 编号，额外事件用 E 编号');
     const mods=args.slice(coded?2:1);
     const ev=register(key,coded?b:a,coded?a:'',mods.find(v=>v.startsWith('说明='))?.slice(3));
     use().events.push({...ev,has:mods.filter(v=>!v.startsWith('说明=')).map(x=>condition(x))});break
   }
   default:use().lines.push(line);tail='';
  }
  if(tail)use().lines.push(tail)
 }
 flush();
 if(block)fail('隐藏剧情「'+block.name+'」缺少【隐藏结束】');
 if(segment)fail(segment.ending?'结局缺少【结束】':'缺少【事件回放结束】');
 for(const ref of references)if(!events.has(ref.event)){
   const named=[...events.values()].filter(e=>e.kind==='关键事件'&&'关键事件·'+e.name===ref.event);
   if(ref.test&&named.length===1)ref.test.event=named[0].id;
   else errors.push('第 '+ref.line+' 行　找不到「'+ref.event+'」')
 }
 spans.forEach((span,index)=>{
   if(span.ref)span.records=[...events.values()].filter(e=>e.kind!=='结局'&&(e.code||e.name)===span.ref);
   if(!span.records.length)errors.push('第 '+span.line+' 行　找不到回放事件 '+span.ref);
   for(const record of span.records){
     if(record.span!=null)errors.push('重复的回放范围 '+record.id);
     record.span=index
   }
   for(let i=span.first;i<=span.last;i++)pages[i].span=index
 });
 if(pending.length)fail('分支「'+pending.join('、')+'」还没有内容');
 if(!pages.length)fail('还没有可读的正文');
 for(const p of pages){
  const resolveName=label=>{
   if(!names.has(label))errors.push('第 '+p.line+' 行　找不到节点「'+label+'」');
   return names.get(label)
  };
   const destination=label=>{
     const id=resolveName(label);
     if(id!==undefined&&pages[id].extra!==p.extra)errors.push('第 '+p.line+' 行　不能跨隐藏剧情跳转，请使用【触发】或【返回正文】');
     return id
   };
   if(p.trigger&&!extras.has(p.trigger.name))errors.push('第 '+p.trigger.line+' 行　请在文末定义隐藏剧情「'+p.trigger.name+'」');
   if(p.endings){
     if(p.options.length||p.rules||!p.jump)errors.push('第 '+p.line+' 行　结局判定请另用一页，末尾用【跳转】指定默认去向');
     for(const rule of p.endings){
       rule.next=destination(rule.target);
       if(events.get('结局·'+rule.target)?.name==='完美结局')rule.perfect=true
     }
     p.endings.sort((a,b)=>Number(b.perfect)-Number(a.perfect))
   }
  if(p.recall){
   p.letterIds=p.recall.map(resolveName);
   if(p.letterIds.some(id=>pages[id]?.type!=='信件'||id>=p.id))errors.push('第 '+p.line+' 行　重读需要指向前面的信件')
  }
  for(const r of p.rules||[]){r.id=resolveName(r.when);r.next=destination(r.target)}
  if(p.jump&&p.options.length)errors.push('第 '+p.line+' 行　选项页不能同时跳转，请在每项后写目标。');
  p.next=p.end?null:p.jump?destination(p.jump):p.returnToStory?null:(p.id+1<pages.length?p.id+1:null);
  for(const item of p.options){
   if(item.when!==undefined){item.id=resolveName(item.when);p.filtered=true}
    item.next=destination(item.target)
  }
 }
 // 无法抵达的页面通常来自分支名笔误，保留原稿供作者校对。
 if(errors.length)throw new Error(errors.slice(0,8).join('\n'));
 // 仅调整配乐或注释不改变正文存档。保留正文的原始标点、空行和换行。
 source=raw.filter(s=>!/^\s*(?:\/\/|【音乐[｜|])/.test(s)).join('\n');
 let hash=2166136261;
 for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619);
 return {pages,covers,extras,spans,volume,events:[...events.values()],photos:[...media.values()],fields:[...fields],demo:isDemo,key:'snow-reader-v1-'+(hash>>>0).toString(36)}
}
// 只用当前游标之前的路径求值。回退改选时，旧分支不能改变信件、选项和去向。
function pageAt(book,trail,at=trail.length-1){
 const page=book.pages[trail[at].id];
 if(!page)throw new Error('此存档的页面不在当前稿件中');
 if(!page.extra&&!page.letterIds&&!page.filtered&&!page.rules)return page;
 const result={...page};
 if(page.extra){
   // 同一段可从多个日期进入。日期、跳回位置随这次阅读保存，不改共享定义。
   const step=trail[at],caller=book.pages[trail[step.origin]?.id];
   if(!caller||caller.trigger?.name!==page.extra)throw new Error('额外剧情缺少原始触发页');
   result.day=caller.day;result.date=caller.date;result.ep=caller.ep;
   if(!result.scene)result.scene=caller.scene;
   if(result.next==null)result.next=step.resume;
   if(page.photos)result.photos=page.photos.map(pic=>photoOn(pic,caller.date));
   if(!page.letterIds&&!page.filtered&&!page.rules)return result
 }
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
function walk(book,trail,through=trail.length-1,review=false){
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
  const opt=review&&i===through&&through<trail.length-1?null:page.options[step.pick];
  for(const [key,delta] of [...page.points,...opt?.points||[]]){
   values[key]=(values[key]||0)+delta;
   changes.push({day:page.day,date:page.date,what:opt?.text||page.scene||page.title||page.type,key,delta})
  }
  for(const e of page.events)if(!e.has||passes(e.has,{values,hits}))hits.add(e.id);
  if(step.seen&&page.photos)for(const p of page.photos)if(p.collect&&(!step.visible||step.visible.includes(p.uid)))album.set(p.uid,p)
 }
 return {values,hits,album:[...album.values()],changes,name}
}
function follow(book,history,at,edit={}){
 const step=history[at],p=pageAt(book,history,at);
 let target=p.options.length?p.options[edit.pick]?.next:p.next;
 if(p.options.length&&!p.options[edit.pick])throw new Error('请先选择一项');
 const changed=Object.keys(edit).some(k=>JSON.stringify(edit[k])!==JSON.stringify(step[k]));
 const route=changed?history.slice(0,at+1):history.slice();
 route[at]={...step,...edit};
 let context={};
 // 先结算刚离开的一页，包括本次选择的分数。只在作者标记的位置检查。
 if(p.trigger||p.endings){
   const d=walk(book,route,at);
   if(p.endings)target=p.endings.find(r=>passes(r.has,d))?.next??target;
   if(p.trigger){
     const x=book.extras.get(p.trigger.name),day=Number(p.day);
     const allowed=!x.range||(day>=x.range.from&&day<=x.range.to);
     if(x.first!==null&&allowed&&!x.records.some(e=>d.hits.has(e.id))&&passes(x.rules,d)){
       context={origin:at,resume:target};target=x.first
     }
   }
 }
 if(target==null)return {history:route.slice(0,at+1),at,end:true};
 if(p.extra&&book.pages[target].extra===p.extra)context={origin:step.origin,resume:step.resume};
 const old=route[at+1];
 if(old?.id!==target||old.origin!==context.origin||old.resume!==context.resume)
   route.splice(at+1,route.length,{id:target,...context});
 return {history:route,at:at+1,end:false}
}
function result(p,d){
 return (p.checks||[]).find(r=>passes(r.has,d))?.label||''
}
// 仅查询玩家实际走过的路线，跳过的分支与回溯游标之后的音乐均不生效。
function musicAt(book,trail,at=trail.length-1){
 for(let i=at;i>=0;i--){
  const page=book.pages[trail[i].id];
  if(page.music)return {key:i+':'+page.id,command:page.music};
 }
 return null
}
// 沿本次选择仍可能抵达的页面寻找机会。未来数值未知，最后一次检查前不提前标记错过。
function remaining(book,trail,at){
 const queue=[trail[at].id],visited=new Set(),out=new Set(),past=new Set(trail.slice(0,at).map(s=>s.id));
 // 空定义供作者预留，不把没有任何机会的空槽提前算成玩家错过。
 for(const x of book.extras.values())if(x.first===null)x.records.forEach(e=>out.add(e.id));
 if(trail[at].resume!=null)queue.push(trail[at].resume);
 while(queue.length){
   const id=queue.pop();
   if(id==null||visited.has(id))continue;
   visited.add(id);
   const p=book.pages[id],now=id===trail[at].id;
   if(!now||p.options.length)for(const e of p.events)out.add(e.id);
   if(p.trigger){
     const x=book.extras.get(p.trigger.name);
     if(!x.range||(+p.day>=x.range.from&&+p.day<=x.range.to)){
       x.records.forEach(e=>out.add(e.id));queue.push(x.first)
     }
   }
   const live=now?pageAt(book,trail,at):p;
   if(live.options.length)live.options.forEach(opt=>queue.push(opt.next));
   else{
     const fixed=live.rules?.find(r=>past.has(r.id));
     queue.push(fixed?fixed.next:live.next);
     if(!now)for(const r of live.rules||[]){
       if(r===fixed)break;
       if(r.id>=trail[at].id)queue.push(r.next)
     }
     for(const r of live.endings||[])queue.push(r.next)
   }
 }
 return out
}
return {parse,pageAt,walk,follow,result,musicAt,remaining}
})();
if(typeof module!=='undefined')module.exports=SnowBook;
