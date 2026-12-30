/* iOS X 聊天室。引擎只读取数据，系统提示单语，台词与输入稿按 ko / zh 成对显示。 */
'use strict';
const SnowChat=(()=>{
 // 只在加载时作格式转换。聊天引擎、原始台词、每场计分相互独立。
 function fromText(source,file='聊天室'){
  const room={opening:[],questions:[],ordinary:[]};
  let dest=null,q=null,n=0;
  const fail=s=>{throw Error(file+' 第 '+n+' 行　'+s)};
  function integer(s,min=0){
   if(!/^-?\d+$/.test(s)||!Number.isSafeInteger(+s)||+s<min)fail('请检查分数或等待毫秒数');
   return +s
  }
  for(const raw of source.split(/\r?\n/)){
   n++;
   const line=raw.trim();if(!line||line.startsWith('//'))continue;
   const tag=line.match(/^【([^】]+)】(.*)$/);
   if(tag){
    const [op,a,b]=tag[1].split(/[|｜]/),v=tag[2];
    switch(op){
     case '标题':room.title=v;break;
     case '进入':room.enter=v;break;
     case '退出':room.exit=v;break;
     case '开场':q=null;dest=room.opening;break;
     case '普通收尾':q=null;dest=room.ordinary;break;
     case '问题':case '隐藏问题':
      q={prompt:[],options:[],reply:[]};dest=q.prompt;
      if(op==='问题')room.questions.push(q);
      else{
       if(room.hidden)fail('每场只支持一个隐藏问题');
       room.hidden={threshold:integer(a),pauseMs:integer(b??'2000'),typing:'对方正在输入中……',question:q}
      }
      break;
     case '回复':if(!q)fail('请先写问题');dest=q.reply;break;
     case '撤回等待':if(!q)fail('请先写问题');q.afterEraseMs=integer(a);break;
     case '输入提示':if(!room.hidden)fail('请先写隐藏问题');room.hidden.typing=v;break;
     default:fail('不认识的聊天室标签 '+op)
    }
    continue
   }
   const fields=line.split('｜'),[side,ko,zh,score]=fields;
   if(!dest||!ko||!zh||fields.length>(side==='选项'?4:3))fail('请用「对方｜韩文｜中文」格式');
   if(side==='我'||side==='对方')dest.push({side:side==='我'?'me':'them',ko,zh});
   else if(q&&side==='草稿')(q.drafts??=[]).push({ko,zh});
   else if(q&&side==='选项'){
    const opt={ko,zh};if(score!==undefined)opt.score=integer(score,-Infinity);q.options.push(opt)
   }else fail('请检查角色、问题或选项')
  }
  if(!room.enter||!room.exit)fail('缺少进入或退出提示');
  check(room);return room
 }
 function check(room){
  const pair=v=>typeof v?.ko==='string'&&typeof v?.zh==='string';
  const validList=rows=>Array.isArray(rows)&&rows.every(row=>pair(row)&&['them','me'].includes(row.side));
  if(!room||!Array.isArray(room.questions)||!room.questions.length||!validList(room.opening)||!validList(room.ordinary))
   throw Error('聊天室配置不完整');
  for(const q of [...room.questions,...(room.hidden?[room.hidden.question]:[])]){
   if(!validList(q.prompt)||!validList(q.reply)||!q.options?.length||
    !q.options.every(o=>pair(o)&&Number.isFinite(o.score??0))||!(q.drafts||[]).every(pair))throw Error('请检查聊天室问题、选项和双语消息');
  }
  if(room.hidden&&!Number.isFinite(room.hidden.threshold))throw Error('请检查聊天室隐藏条件')
 }
 // 根据已选项重建消息，分数只在这里计算，不写入正文数值、路线或存档。
 function chatPlan(room,choices){
  const rows=[{kind:'status',text:room.enter}];
  let score=0;
  function say(list){for(const item of list)rows.push({kind:item.side,text:item})}
  function ask(question,index){
   say(question.prompt);
   if(question.drafts?.length)rows.push({kind:'drafts',list:question.drafts,delay:question.afterEraseMs??2000});
   const option=question.options[choices[index]];
   if(!option){
    rows.push({kind:'ask',q:index,options:question.options});
    return false
   }
   rows.push({kind:'me',text:option,chosen:index});
   score+=option.score??0;
   say(question.reply);return true
  }
  say(room.opening);
  for(const [i,question] of room.questions.entries())if(!ask(question,i))return rows;
  const extra=room.hidden;
  if(extra&&score>=extra.threshold){
   rows.push({kind:'wait',delay:extra.pauseMs??2000,text:extra.typing});
   if(!ask(extra.question,room.questions.length))return rows
  }else say(room.ordinary);
  rows.push({kind:'status',text:room.exit},{kind:'done'});
  return rows
 }
 function chatWindow(){
  return '<section class="chat" aria-label="X 聊天室">'+
   '<div class="chatHead"><button data-chat="back" aria-label="返回上一步"><svg><use href="#back"/></svg>返回</button><strong>对方</strong>'+
   '<div class="chatTools"><button data-chat="speed" aria-label="切换聊天速度"></button><button data-chat="menu" aria-label="目录与设置"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.65"/><circle cx="12" cy="12" r="1.65"/><circle cx="19" cy="12" r="1.65"/></svg></button></div></div>'+
   '<div class="chatLog" role="log" aria-live="polite"></div>'+
   '<div class="lower"><div class="compose"><div class="draft" aria-live="off"></div><span class="sendArrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20V4M5 11l7-7 7 7"/></svg></span></div><div class="answers"></div></div></section>'
 }
 function startChat(root,room,state,hooks){
  check(room);
  root.innerHTML=chatWindow();
  const pick=q=>root.querySelector(q);
  const log=pick('.chatLog'),box=pick('.draft'),answers=pick('.answers'),compose=pick('.compose');
  const speed=pick('[data-chat="speed"]');
  const halt={};let seq=0,stopped=false;
  state.answers??=[];state.cursor??=0;
  function el(cls,txt,tag='div'){
   const node=document.createElement(tag);node.className=cls;if(txt!=null)node.textContent=txt;return node
  }
  function pair(parent){
   const ko=el('ko'),zh=el('zh');
   ko.lang='ko';zh.lang='zh-CN';parent.replaceChildren(ko,zh);return [ko,zh]
  }
  const scroll=()=>{log.scrollTop=log.scrollHeight};
  const prefs=()=>{speed.textContent=hooks.speed()+'×'};
  speed.onclick=()=>{hooks.faster();prefs()};prefs();
  pick('[data-chat="menu"]').onclick=hooks.menu;
  const stale=id=>stopped||seq!==id;
  // 菜单打开时暂停计时。回看、改选和退出均令上一次播放失效。
  async function sleep(ms,id){
   do{
    if(stale(id))throw halt;
    const rate=hooks.speed(),part=Math.min(60,ms/rate);
    await new Promise(r=>setTimeout(r,part));
    if(stale(id))throw halt;
    if(!hooks.paused()&&!document.hidden)ms=Math.max(0,ms-part*rate)
   }while(ms>0||hooks.paused()||document.hidden)
  }
  function add(row,instant=false){
   let bubble;
   if(row.kind==='status')bubble=el('status',row.text);
   else{
    bubble=el('bub '+row.kind+(instant?'':' incoming'));
    bubble.setAttribute('aria-label',row.kind==='me'?'我':'对方');
    const [ko,zh]=pair(bubble);ko.textContent=row.text.ko;zh.textContent=row.text.zh;
   }
   log.append(bubble);scroll()
  }
  // 用同一进度驱动两行。删除过程只操作输入框，永不追加至聊天记录。
  async function type(msg,erase,id){
   const a=Array.from(msg.ko),b=Array.from(msg.zh),n=Math.max(a.length,b.length,1);
   const [ko,zh]=pair(box);
   const paint=k=>{
    ko.textContent=a.slice(0,Math.ceil(k*a.length/n)).join('');
    zh.textContent=b.slice(0,Math.ceil(k*b.length/n)).join('');
    box.scrollTop=box.scrollHeight;scroll()
   };
   for(let i=1;i<=n;i++){await sleep(erase?92:66,id);paint(i)}
   await sleep(erase?1100:320,id);
   if(erase)for(let i=n-1;i>=0;i--){await sleep(48,id);paint(i)}
   box.replaceChildren();scroll()
  }
  function showAnswers(row,id){
   answers.replaceChildren();
   for(const [value,option] of row.options.entries()){
    const button=el('answer',option.zh,'button');
    button.onclick=()=>{
     if(stale(id)||hooks.paused()||state.answers.length!==row.q)return;
     answers.replaceChildren();state.answers.push(value);
     hooks.save(true);play(false)
    };
    answers.append(button)
   }
   scroll()
  }
  async function play(restore){
   const id=++seq,rows=chatPlan(room,state.answers);
   if(restore){
    log.replaceChildren();box.replaceChildren();answers.replaceChildren();compose.hidden=false;
    state.cursor=Math.max(0,Math.min(state.cursor,rows.length-1));
    for(const row of rows.slice(0,state.cursor))if(['status','them','me'].includes(row.kind))add(row,true)
   }
   try{
    for(let i=state.cursor;i<rows.length;i++){
     if(stale(id))return;
     const row=rows[i];
     switch(row.kind){
      case 'status':if(i)await sleep(1030,id);add(row);break;
      case 'them':{
       const continuation=rows[i-1]?.kind==='wait';
       await sleep(continuation?160:310,id);
       const indicator=el('bub them typing');indicator.setAttribute('aria-label','对方正在输入');
       indicator.innerHTML='<i></i><i></i><i></i>';log.append(indicator);scroll();
       await sleep(continuation?240:Math.min(1450,370+row.text.zh.length*44),id);
       indicator.remove();add(row);break
      }
      case 'me':
       await sleep(280,id);await type(row.text,false,id);if(stale(id))return;add(row);break;
      case 'drafts':
       await sleep(730,id);
       for(const [j,txt] of row.list.entries()){
        if(j)await sleep(400,id);
        await type(txt,true,id)
       }
       await sleep(row.delay,id);break;
      case 'wait':{
       await sleep(row.delay,id);
       const hint=el('typing',row.text);log.append(hint);scroll();
       await sleep(1350,id);hint.remove();break
      }
      case 'ask':
       if(!restore&&rows[i-1]?.kind!=='drafts')await sleep(300,id);
       showAnswers(row,id);return;
      case 'done':{
       compose.hidden=true;
       const button=el('finish','结束聊天','button');
       button.onclick=()=>{if(!stale(id)&&!hooks.paused())hooks.finish()};
       answers.replaceChildren(button);scroll();return
      }
     }
     if(stale(id))return;
     state.cursor=i+1;hooks.save(false);restore=false
    }
   }catch(e){if(e!==halt)throw e}
  }
  function rewind(){
   if(!state.answers.length)return hooks.back();
   state.answers.pop();
   state.cursor=chatPlan(room,state.answers).length-1;
   hooks.save(true);play(true)
  }
  pick('[data-chat="back"]').onclick=rewind;
  play(true);
  return {rewind,destroy(){stopped=true;seq++}}
 }
 return {check,chatPlan,startChat,fromText}
})();
if(typeof module!=='undefined')module.exports=SnowChat;
