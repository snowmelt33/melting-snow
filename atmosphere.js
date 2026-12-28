(()=>{
const $=s=>document.querySelector(s),page='reading';
function snowfall(){
 const canvas=$('#snow'),ctx=canvas.getContext('2d');
 let w,h,flakes,lightSnow,last=0,raf=0;
 // Bake soft edges once. Small angular particles and out-of-focus flakes move at different speeds.
 function flakeSprite(i){
  const c=document.createElement('canvas');c.width=c.height=96;
  const a=c.getContext('2d');
  a.translate(48,48);a.rotate(i*1.4);
  if(i===6){
   a.strokeStyle='#e4edf1';a.lineWidth=5.5;a.lineJoin=a.lineCap='round';
   for(let n=0;n<6;n++){
    a.rotate(Math.PI/3);a.beginPath();a.moveTo(0,0);a.lineTo(0,-40);
    for(const d of [12,25]){a.moveTo(-8,-d-8);a.lineTo(0,-d);a.lineTo(8,-d-8)}
    a.stroke();
   }
  }else{
   const g=a.createRadialGradient(0,0,0,0,0,47);
   const rgb=i===4?'227,239,247':'252,253,255';
   const stops=[[[0,1],[.45,1],[.7,.65],[1,0]],[[0,1],[.39,1],[.64,.88],[.85,.14],[1,0]],[[0,1],[.52,.98],[.7,.8],[.8,.15],[1,0]],[[0,.96],[.42,.77],[.65,.45],[1,0]],[[0,.89],[.59,.89],[.72,1],[.83,.15],[1,0]],[[0,.9],[.26,.68],[.68,.24],[1,0]]][i];
   for(const [p,alpha] of stops)g.addColorStop(p,'rgba('+rgb+','+alpha+')');
   if(i<3){a.scale(.67+i*.094,1);a.transform(1,.08,.16,1,0,0)}
   a.fillStyle=g;a.fillRect(-48,-48,96,96);
  }
  return c
 }
 const sprites=Array.from({length:7},(_,i)=>flakeSprite(i));
 function resize(){
  if(w===innerWidth&&h===innerHeight)return;
  const d=Math.min(devicePixelRatio,2);
  w=innerWidth;h=innerHeight;canvas.width=w*d;canvas.height=h*d;
  ctx.setTransform(d,0,0,d,0,0);
  const scale=Math.min(1.38,Math.max(1.05,Math.sqrt(w/490)));
  flakes=[];
  lightSnow=[];
  const density=Math.max(.68,Math.min(3.25,w*h/334000));
  // Each depth band has its own quota so sparse scenes keep their larger flakes.
  function layer(homeCount,storyCount,low,high,opacity,speed,kinds){
   const count=Math.round(homeCount*density);
   const keep=Math.round(storyCount*density);
   for(let j=0;j<count;j++){
    const x=Math.random()*w,y=Math.random()*h,depth=Math.random();
    const kind=kinds[Math.floor(Math.random()*kinds.length)];
    const f={x,y,r:(low+(high-low)*depth)*scale,a:opacity*(.57+Math.random()*.43),
     v:speed*(.65+depth*.36+Math.random()*.22),p:Math.random()*6.28,kind};
    flakes.push(f);
    if(j<keep)lightSnow.push(f);
   }
  }
  layer(140,50,1.0,2.3,.75,9,[0,1,2]);
  layer(55,23,2.4,4.4,.95,14,[0,1,2,3]);
  layer(17,8,4.5,8.2,.97,18,[1,2,3,4]);
  layer(6,3,8,14,.76,23,[2,3,4]);
  layer(5,2,15,31,.29,18,[3,4,5]);
  layer(4,2,46,88,.11,16,[5]);
  layer(2,1,15,22,.52,14,[6]);
 }
 function draw(t){
  raf=0;
  if(document.hidden||canvas.hidden)return;
  if(t-last>32||last===0){
   const dt=Math.min(.06,(t-last)/1000);last=t;
   ctx.clearRect(0,0,w,h);
   const cover=!document.querySelector("#home").hidden,cx=w/2,cy=h*.39,ex=Math.min(w*.45,h*.43),ey=Math.min(w*.21,h*.19);
   for(const f of (cover?flakes:lightSnow)){
    f.y+=dt*f.v; f.x+=dt*f.v*(.34*Math.sin(t*.00068+f.p)-.13);
    if(f.y>h+f.r){f.y=-f.r;f.x=Math.random()*w}
    if(f.x>w+f.r)f.x=-f.r;if(f.x<-f.r)f.x=w+f.r;
    let veil=1;
    if(cover){
     const dist=((f.x-cx)/ex)**2+((f.y-cy)/ey)**2;
     const textZone=(f.x-cx)**2/Math.min(w*.43,186)**2+((f.y-h*.537)/(h*.065))**2;
     veil=Math.max(.045,Math.min(1,(dist-.53)*1.46,textZone*.79));
    }else if(f.r>5){
     // Larger flakes are soft behind the text and clearer at the edges.
     const side=Math.abs(f.x-cx)/Math.min(w*.5,365);
     const end=Math.abs(f.y-h*.5)/(h*.5);
     const edge=Math.min(1,Math.max(side,end)**3);
     veil=(f.r>8?.26:.57)+(f.r>8?.74:.43)*edge;
    }
    const alpha=f.a*veil*(.87+.13*Math.sin(t*.001+f.p));
    if(alpha<.035)continue;
    ctx.globalAlpha=alpha;
    if(f.kind===6){
     ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.p+t*.00009);
     ctx.drawImage(sprites[6],-f.r/2,-f.r/2,f.r,f.r);ctx.restore();
    }else ctx.drawImage(sprites[f.kind],f.x-f.r/2,f.y-f.r/2,f.r,f.r);
   }
  }
  raf=requestAnimationFrame(draw)
 }
 function refresh(){if(!raf){last=0;raf=requestAnimationFrame(draw)}}
 new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['class']});
 new MutationObserver(refresh).observe(canvas,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('resize',()=>{resize();refresh()});resize();refresh();
}
// A sparse original music-box score. Audio only starts on a user gesture.
let audio,bus,music=false,clock,bar=0;
const chords=[[45,52,59,60,64,71],[41,48,55,57,60,69],[48,55,59,62,64,67],[43,50,57,59,62,67],[45,52,55,60,64,72],[40,47,55,59,62,71],[41,48,55,57,60,69],[43,50,57,60,62,67]];
function play(n,t,len,vol){
 const o=audio.createOscillator(),gain=audio.createGain();
 o.frequency.value=440*2**((n-69)/12);gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(vol,t+.045);gain.gain.exponentialRampToValueAtTime(.0001,t+len);
 o.connect(gain);gain.connect(bus);o.start(t);o.stop(t+len+.1);
}
function measure(){
 const a=chords[bar%8],t=audio.currentTime+.05;
 [0,1,3,2,4,3,5,4].forEach((k,i)=>{if((bar+i)%5===4&&i>0)return;play(a[k],t+i*.56,i?3.7:6,i===6?.058:.041)});
 if(bar%2===0)play(a[5],t+1.12,4,.05);bar++;
}
function chime(){if(music){play(76,audio.currentTime,1.25,.09);play(79,audio.currentTime+.2,1.5,.08)}}
$('#music').onclick=async function(){
 try{
 if(!audio){audio=new (window.AudioContext||window.webkitAudioContext)();bus=audio.createGain();bus.connect(audio.destination);bus.gain.value=0}
 await audio.resume();music=!music;
 bus.gain.setTargetAtTime(music?.72:0,audio.currentTime,.09);
 if(music){measure();clock=setInterval(measure,4480)}else clearInterval(clock);
 this.title=music?'关闭音乐':'开启音乐';this.setAttribute('aria-label',this.title);this.setAttribute('aria-pressed',music);
 }catch{this.title='当前浏览器不支持音乐';this.disabled=true}
};
document.addEventListener('visibilitychange',()=>{if(audio&&music)document.hidden?audio.suspend():audio.resume()});

snowfall();})();