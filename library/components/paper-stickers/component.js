(()=>{
const drawings = {
  "Blinking eye": "sight",
  "Closing eye": "blind",
  "Heartbeat": "pulse",
  "Two profiles": "minds",
  "Brain": "cells",
  "Signals": "signal",
  "Eclipse": "eclipse",
  "Awake chip": "emergence",
  "Bolts": "halo",
  "Chip": "processor",
  "Chip vs brain": "split",
  "Glancing eye": "reflection",
  "Question": "thought",
  "Spark": "synapse",
  "Brain to smile": "feeling",
  "Torn smile": "choice",
  "Eye and bolts": "echo"
};
VideoLibrary.register({
 id:"paper-stickers", name:"Paper Stickers", category:"Media", collection:"Photos & media", order:15,
 source:"Ink and torn paper", duration:2.3, preview:{background:"photo"},
 tags:["ink","paper","halftone","eye","sticker","heart","brain","smile","tear"],
 description:"Eight torn-paper scenes and nine transparent stickers. Size and vertical offset apply to the transparent drawings.",
 params:[
  {key:"drawing",label:"Drawing",type:"select",options:Object.keys(drawings),default:"Blinking eye"},
  {key:"size",label:"Sticker size",type:"number",min:.3,max:1.5,step:.05,default:1},
  {key:"offsetY",label:"Sticker offset (px)",type:"number",min:-900,max:900,default:0}
 ],
 css:".vl-paper-stickers canvas{position:absolute;inset:0;width:1080px;height:1920px;visibility:hidden}",
 html(p,c){return '<canvas id="'+c.id('art')+'" width="1080" height="1920"></canvas>'},
 animate:paintSticker
});
// Monochrome cut-paper artwork. One seekable drawing stage per Cutnote layer.
function paintSticker(tl,p,c){
const K='#101010',W='#fdfdfd',G='#dedede',T=Math.PI*2,{sin,cos,abs,pow}=Math;
function rnd(seed){let v=seed;return ()=>((v=Math.imul(v,1664525)+1013904223>>>0)/4294967296)}
function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d')}
function clamp(x){return Math.max(0,Math.min(1,x))}
function ramp(t,a,b){const f=clamp((t-a)/(b-a));return f*f*(3-2*f)}
function pop(t){const x=clamp(t)-1;return 1+2.08*x*x*x+1.08*x*x}
function frame(g,x,y,z,r,fn){g.save();g.translate(x,y);g.rotate(r);g.scale(z,z);fn();g.restore()}
function point(g,x,y,r,fill=K,edge=null,width=0){g.beginPath();g.arc(x,y,r,0,T);if(fill){g.fillStyle=fill;g.fill()}if(edge){g.lineWidth=width;g.strokeStyle=edge;g.stroke()}}
function path(g,d,fill=K,edge=null,width=0){
 const p=typeof d==='string'?new Path2D(d):d;if(fill){g.fillStyle=fill;g.fill(p)}if(edge){g.strokeStyle=edge;g.lineWidth=width;g.stroke(p)}return p
}
function ink(g,d,w=4,c=K){return path(g,d,null,c,w)}
function poly(pts){const p=new Path2D();pts.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y));p.closePath();return p}
function cut(g,d,fill=W,border=19,pen=6){
 const p=typeof d==='string'?new Path2D(d):d;g.save();g.translate(6,12);g.shadowColor='#0009';g.shadowBlur=13;
 path(g,p,'#000a','#0007',border*2+pen);g.restore();path(g,p,W,W,border*2+pen);path(g,p,fill,K,pen);return p
}
function clip(g,p,fn){g.save();g.clip(p);fn();g.restore()}
function ray(g,x,y,r,angle=0,c=W){
 const pts=[];for(let j=0;j<8;j++){const a=angle+j*T/8,s=r*(j%2?.2:j%4===0?.78:1);pts.push([x+s*cos(a),y+s*sin(a)])}path(g,poly(pts),c)
}
function spikes(g,x,y,r,n,seed,tooth=.29){
 const rand=rnd(seed),pts=[];for(let i=0;i<n*2;i++){let a=T*i/(n*2);let s=r*(1-rand()*.12)*(i%2?1-tooth:1);pts.push([x+s*cos(a),y+s*sin(a)])}return poly(pts)
}
function burst(g,t,R,n=32,seed=7){
 const s=rnd(seed);
 for(let j=0;j<n;j++){
  let a=(j+.23*s())/n*T,dist=R*(.94+.12*s()),end=dist+(36+116*s())*(.87+.13*sin(j+t*7)),w=.008+s()*.019;
  path(g,poly([[cos(a-w)*dist,sin(a-w)*dist],[cos(a)*end,sin(a)*end],[cos(a+w)*dist,sin(a+w)*dist]]),W)
 }
}
function mark(g,x,y,rot,scale=1){
 frame(g,x,y,scale,rot,()=>{
  for(let i=-1;i<=1;i++){
   const d=poly([[0,i*19],[i?72:122,i*75-14],[i?82:128,i*75+12]]);
   path(g,d,K,W,13);path(g,d,K)
  }
 })
}
const dot=surface(24,24);point(dot,6,6,3.1);point(dot,18,18,3.1);
const dots=dot.createPattern(dot.canvas,'repeat');
const screen=surface(24,24);point(screen,6,6,4.4,W);point(screen,18,18,4.4,W);
const pale=screen.createPattern(screen.canvas,'repeat');
const noise=surface(480,480),rng=rnd(734);
for(let i=0;i<26000;i++){noise.fillStyle=i%3?'#00000019':'#ffffff22';noise.fillRect(rng()*480,rng()*480,rng()*2.4+.4,rng()*2+.3)}
const grain=noise.createPattern(noise.canvas,'repeat');
function torn(seed,y,tilt=0,sc=1){
 let r=rnd(seed),pts=[],drift=0;for(let x=-25;x<1120;x+=3+r()*8){
 drift=drift*.92+(r()-.5)*11;pts.push([x,y+tilt*(x-540)+(drift+(r()-.5)*15)*sc])
 }return pts
}
const bases=[];
function backing(index){
 const g=surface(1080,1920),s=rnd(33+index);g.fillStyle=index%2?'#1c1c1c':'#141414';g.fillRect(0,0,1080,1920);
 g.save();g.translate(540,692);g.rotate((index%2?1:-1)*.085);
 for(let y=-700;y<=670;y+=16)for(let x=-640;x<630;x+=16){
  let d=Math.hypot(x,y);if(d<620)point(g,x,y,Math.max(.1,5*(1-d/630)),'#fff7')
 }
 g.restore();
 for(let i=0;i<2;i++){
  g.save();if(i){g.translate(1080,1920);g.rotate(Math.PI)}
  const slant=(index%2?1:-1)*(i?.24:.18);
  const piece=poly([[-30,-25],[1120,-25],...torn(22+index+i*100,i?253:152,slant,1.4).reverse()]);
  g.save();g.translate(0,17);path(g,piece,W);g.restore();path(g,piece,i?'#cbcbcb':'#ededed');
  clip(g,piece,()=>{
   g.save();g.translate(540,50);g.rotate(slant-.07);g.fillStyle=dots;g.fillRect(-750,-220,1500,405);
   g.fillStyle='#111';g.fillRect(-710,-15,1450,9);g.fillRect(-700,0,1410,4);
   for(let j=0;j<120;j++)g.fillRect(-680+11*j,23,1+s()*8,15+34*s());g.restore()
  });g.restore()
 }
 for(let j=0;j<1200;j++){
  const x=s()*1080,y=s()*1920;g.fillStyle=s()>.3?'#ffffff58':'#0009';g.fillRect(x,y,s()*3+.6,s()*3+.4)
 }
 g.fillStyle=grain;g.fillRect(0,0,1080,1920);return g.canvas
}


function texture(g,overlay){
 g.save();g.globalCompositeOperation='source-atop';g.fillStyle=grain;g.globalAlpha=.54;g.fillRect(0,0,1080,1920);
 g.restore()
}
// A torn front curls back as the composition opens, with the fold on the moving edge.
const lip=torn(423,0,-.24,.84);
function peel(g,k,sign){
 if(k>=1)return;
 g.save();if(sign){g.translate(1080,1920);g.rotate(Math.PI)}
 const y=-195+2350*k,p=poly([[-30,-300],[1140,-300],...lip.map(([x,b])=>[x,b+y]).reverse()]);
 g.globalCompositeOperation='destination-in';path(g,p,W);
 g.globalCompositeOperation='source-atop';g.translate(0,-3);
 g.shadowBlur=22;g.shadowColor='#000b';ink(g,p,72,'#8a8a8a');ink(g,p,46,'#e7e7e7');ink(g,p,22,W);g.restore()
}
function scene(id,index,fn){
 if(id!==(drawings[p.drawing] || p.drawing))return;
 const canvas=document.getElementById(c.id('art')),g=canvas.getContext('2d'),a=c.t0,b=c.end;
 function paint(t){
  g.clearRect(0,0,1080,1920);g.save();g.lineCap='round';g.lineJoin='round';
  let sec=t*(b-a),rem=(1-t)*(b-a),overlay=index<0;
  if(!overlay)g.drawImage(bases[index] ||= backing(index),0,0);
  fn(g,t,sec,rem);
  texture(g,overlay);
  if(!overlay){
   if(sec<.245)peel(g,1-pow(1-sec/.245,2),index%2===1);
   else if(rem<.18&&id!=='blind')peel(g,ramp(rem,0,.18),index%2===0)
  }
  g.restore()
 }
 const target={get tick(){return 0},set tick(t){paint(t)}};
 paint(0);tl.set(canvas,{visibility:"visible"},a);tl.set(canvas,{visibility:"hidden"},b);tl.fromTo(target,{tick:0},{tick:1,duration:b-a,ease:'none',immediateRender:false},a)
}
function sticker(id,draw){
 scene(id,-1,(g,t,sec,rem)=>{
  const f=id==='halo'?1:pop(sec/.33),off=ramp(rem,0,.19);
  if(f*off<.005)return;
  // The gallery crops a portrait frame into a landscape card. Centre only its sample.
  const preview=/^pv[0-9]+$/.test(c.uid);
  const y=preview?(id==='halo'?1140:960):id==='processor'?278:id==='halo'?595:1515;
  frame(g,540,y+(preview?0:Number(p.offsetY||0))+95*(1-f)+85*(1-off),f*off*(p.size||1),-.24*(1-f)+.32*(1-off),()=>draw(g,t,sec))
 })
}
function boom(g,t,s,rem,draw,angle=-.06,y=688){
 const f=pop((s-.042)/.35),r=angle*(1-ramp(s,0,.37)*.6)+.025*sin(5*t);
 if(f>.001)frame(g,540,y+(1-f)*165,(.955+.062*t)*f,r,draw)
}
// Hand-inked eye with an etched iris, responsive lids and individual lash strokes.
const iris=surface(450,450);iris.translate(225,225);point(iris,0,0,202,K);
const source=rnd(891);
for(let j=0;j<1030;j++){
 let a=j*T/1030,r=99+source()*39,end=150+source()*43;
 frame(iris,0,0,1,a,()=>ink(iris,'M'+r+' 0 Q'+(r+11)+' '+(source()*16-8)+' '+end+' 0',.6+source()*2,source()>.18?W:'#666'))
}
point(iris,0,0,104,K);point(iris,-61,-70,27,W);point(iris,-28,-38,10,W);ray(iris,55,65,21,0,W);
function eye(g,t,open=1,look=0,lashes=true){
 const h=35+open*237;
 const shape=new Path2D('M-403 4 C-170 '+(-h)+' 118 '+(-h*1.21)+' 402 -1 C169 '+(h*1.06)+' -118 '+(h*.95)+' -403 4Z');
 cut(g,shape,W,24,15);
 clip(g,shape,()=>{
  path(g,'M-470 0 Q-32 288 415 0 V360 H-470Z',dots);
  g.drawImage(iris.canvas,-225+look,-226);
  for(let i=0;i<19;i++)ink(g,'M-416 1 Q-50 '+(-h*1.73+i*4.8)+' 412 0',i<5?5:1.45);
  for(let i=0;i<13;i++)ink(g,'M-413 5 Q-54 '+(h*1.52-i*3.65)+' 409 -3',1.9);
  path(g,'M-414 2 Q-332 -27 -290 12 Q-362 28 -414 2Z',K);
 });
 ink(g,shape,10);
 if(lashes&&open>.28){
  for(let i=-6;i<=6;i++){
   let v=i/7,x=v*375,y=-.818*h*(1-v*v);
   let p=poly([[x-9,y+5],[x+v*54,y-61-25*cos(i*2)],[x+12,y+5]]);
   path(g,p,W,W,9);path(g,p,K)
  }
 }
}
function bolt(g,x,y,s,r){
 frame(g,x,y,s,r,()=>{cut(g,'M-35 -125 L88 -125 L20 -22 L81 -23 L-65 145 L-25 25 L-95 26Z',K,16,5);
 path(g,'M-20 -104 L53 -106 L-13 -7 L36 -9 L-25 69 L-2 7 L-66 7Z',W)})
}
function chip(g,t,awake=false){
 for(let i=-3;i<=3;i++)for(let k=0;k<4;k++)frame(g,0,0,1,k*Math.PI/2,()=>{
  const x=i*41;path(g,poly([[x-9,-167],[x-9,-228],[x+9,-228],[x+9,-167]]),K,W,16)
 });
 const box=new Path2D();box.roundRect(-182,-182,364,364,36);cut(g,box,K,18,4);
 const body=new Path2D();body.roundRect(-143,-143,286,286,23);path(g,body,W);path(g,body,dots);
 if(awake){frame(g,0,0,.332,0,()=>eye(g,t,ramp(t,.12,.56),46*sin(5*t),false));return}
 g.fillStyle=K;g.fillRect(-124,-124,248,248);
 for(let j=-2;j<=2;j++){g.fillStyle=j===0?W:'#555';g.fillRect(-90+j*0,93+j*2,180,1)}
 let h=65-55*pow(.5+.5*cos(9*t+2),16);
 for(const j of [-1,1]){g.fillStyle=W;g.fillRect(j*55-17,-22-h/2,34,h)}
 ink(g,'M-45 44 H-26 V58 H26 V44 H45',13,W);
 for(let k=0;k<4;k++)frame(g,0,0,1,k*T/4,()=>point(g,-154,-154,8,W))
}
// Two halves share an irregular fracture, so the animated split leaves a matching edge.
function smile(g,t,fracture=0,sad=false){
 for(let sign of [-1,1]){
  frame(g,sign*fracture*43,sign*fracture*16,1,.17*fracture*sign,()=>{
   const a=poly([[-8,-240],[7,-125],[-28,-41],[8,-54],[-9,38],[24,25],[-6,113],[8,244],[sign*270,244],[sign*270,-240]]);
   clip(g,a,()=>{
    point(g,4,10,183,'#0009');point(g,0,0,179,W);point(g,0,0,156,W,K,13);
    path(g,'M-144 8 Q-38 214 146 12 Q101 163 -10 151 Q-129 143 -144 8Z',dots);
    for(let j of [-1,1]){
     if(sad)ink(g,'M'+(j*58-27)+' -71 l51 52 m0 -52 l-51 52',16);
     else {g.beginPath();g.ellipse(j*57,-54,15,39-22*pow(.5+.5*cos(t*12),13),0,0,T);g.fillStyle=K;g.fill()}
    }
    ink(g,sad?'M-94 89 Q0 -16 94 89':'M-104 28 C-68 121 68 121 104 28',13);
    if(!sad){ink(g,'M-114 36 l23 -19 M114 36 l-23 -19',11)}
    if(fracture>.04){
     const seam='M1 -178 L7 -125 L-28 -41 L8 -54 L-9 38 L24 25 L-6 113 L1 177';
     ink(g,seam,19,W);ink(g,seam,6,K)
    }
   })
  })
 }
}
function heart(g,t){
 // Cut lobes, branching coronary vessels and hatched return shadows.
 const main='M-153 -107 C-184 -223 -136 -270 -84 -253 C-52 -224 -47 -174 -5 -156 Q61 -213 125 -123 C182 -47 206 149 163 248 Q136 292 70 258 C-33 195 -208 169 -224 58 Q-251 -42 -153 -107Z';
 const arch='M-88 -100 C-136 -232 -120 -303 -60 -317 L-68 -377 L-26 -381 L-15 -326 L10 -325 L17 -393 L65 -387 L53 -317 L77 -304 L109 -357 L151 -333 L123 -277 Q183 -224 131 -121 L79 -138 C127 -262 -54 -249 -10 -141Z';
 cut(g,arch,W,21,8);
 for(let k=0;k<9;k++)ink(g,'M'+(-78+k*4)+' -145 C-133 -345 154 -358 '+(105+k*3)+' -157',2.4);
 let p=cut(g,main,W,21,9);
 clip(g,p,()=>{
  path(g,'M-117 -184 Q-55 -23 112 268 L-264 267 L-284 -188Z',dots);
  path(g,'M-230 -81 Q-146 124 147 260 Q-268 196 -230 -81Z',K);
  for(let i=0;i<23;i++)ink(g,'M'+(-210+i*2)+' -62 Q'+(-238+i*5)+' 118 135 '+(267-i*2.4),1.9);
  for(let i=0;i<17;i++)ink(g,'M'+(98+i*3)+' -109 Q'+(202+i*2)+' 66 '+(122+i*3)+' 238',2.3);
  for(let v of ['M-182 -49 Q-127 -2 -40 -95 Q69 -158 72 -7 C81 93 160 130 144 223','M49 -91 Q-30 -5 -86 28 T-143 102','M36 -61 Q-6 27 47 101 Q87 161 53 226','M70 -18 L113 -44 L150 -33','M-63 15 Q-58 87 -8 116 L13 171','M99 65 Q122 15 150 8','M17 32 Q-38 45 -63 95','M-140 -41 L-158 -89']){
   ink(g,v,14,K);ink(g,v,5,W)
  }
 });
 path(g,'M-166 -109 Q-238 -236 -207 -293 L-128 -288 Q-160 -181 -90 -151Z',W,K,8);
 path(g,'M-211 -291 Q-166 -317 -126 -287 Q-167 -260 -211 -291Z',K);
 path(g,'M-73 -64 Q-60 -226 145 -239 L159 -186 Q22 -170 -5 -59Z',W,K,9);
 for(let j=0;j<6;j++)ink(g,'M'+(-55+6*j)+' -91 Q-23 -189 140 '+(-229+6*j),2.1);
 path(g,'M138 -241 Q186 -230 157 -182 Q115 -197 138 -241Z',K);
}
function brain(g){
 const side='M-93 -197 C-202 -218 -219 -161 -251 -126 Q-325 -110 -321 -39 Q-389 18 -333 82 Q-319 151 -236 138 C-195 195 -129 172 -90 149 Q-22 197 56 140 C140 154 175 96 226 116 Q320 139 332 63 C380 -5 338 -63 305 -80 Q305 -155 218 -159 Q179 -233 104 -211 Q1 -267 -93 -197Z';
 cut(g,'M-106 84 Q-116 204 33 200 L87 274 L145 263 L109 158 Q278 227 293 99 L188 39Z',W,17,8);
 for(let i=0;i<11;i++)ink(g,'M'+(17+11*i)+' 135 Q218 '+(257-i*6)+' 284 '+(96+i*3),3);
 let p=cut(g,side,W,19,9);
 clip(g,p,()=>{
  path(g,'M-354 -4 Q-197 173 -80 98 Q254 -41 382 24 L362 219 L-362 219Z',dots);
  const lobes=['M-327 -43 Q-206 -83 -225 16 Q-245 86 -186 67','M-247 -128 Q-183 -176 -151 -110 T-98 -59','M-94 -195 C-203 -135 -74 -28 -39 -130','M-149 173 C-120 91 -197 134 -181 34 Q-163 -16 -96 5 Q-52 28 -105 76','M-200 133 Q-255 85 -282 123','M-281 -5 Q-319 11 -295 59','M6 -227 C92 -201 63 -144 -15 -174','M111 -209 C45 -183 150 -113 55 -91 Q-60 -80 -29 7 Q-13 41 37 18','M-92 150 C-145 85 -31 104 0 64 Q77 -8 145 27','M57 142 Q-22 140 51 72 Q127 31 229 76','M216 -160 Q137 -135 169 -64 Q202 20 260 -11','M312 -76 Q219 -125 218 -65','M83 -79 Q69 -26 119 -27','M338 47 Q273 -3 227 56','M-51 2 Q-73 -22 -117 -39'];
  for(let d of lobes){g.save();g.translate(3,9);ink(g,d,15,'#aaa');g.restore();ink(g,d,10)}
  for(let i=0;i<26;i++)ink(g,'M'+(i*26-338)+' 61 l-17 29',2.2)
 })
}
function profile(g,dir,t){
 frame(g,dir===1?275:805,687,.837,dir*(.038*sin(t*6)-.043),()=>{
  g.scale(dir,1);
  const p=cut(g,'M-221 301 Q-159 214 -190 99 C-358 -105 -218 -364 11 -326 C149 -321 205 -162 179 -78 Q169 -54 226 7 Q242 29 182 38 Q168 45 191 76 L166 95 L182 111 L167 126 Q164 137 174 169 Q181 215 68 197 Q32 204 40 330 L-239 369Z',dir===1?K:W,21,7);
  clip(g,p,()=>{
   const opposite=dir===1?W:K;
   path(g,'M-320 -355 Q-40 -135 -106 -30 Q-142 123 55 338 L-317 371Z',dir===1?pale:dots);
   for(let i=0;i<9;i++)ink(g,'M'+(-112+i*11)+' -217 Q-10 -280 '+(26+i*14)+' -189',2.3,opposite);
   ink(g,'M66 33 Q117 7 128 45 M122 98 Q146 90 172 96',4,opposite);
   frame(g,84,-66,.18,-.08,()=>eye(g,t,.87+sin(t*4)*.1,dir*48*cos(t*5.8),false))
  })
 })
}
function thought(g){
 cut(g,'M-126 -59 C-122 -136 86 -165 126 -79 Q193 42 21 75 L-50 124 L-40 73 Q-147 71 -126 -59Z',W,14,7);
 ink(g,'M-30 -48 C-28 -112 71 -94 45 -34 C31 -12 -3 -27 0 8',22);point(g,0,39,12)
}
function arrow(g,x,y,a,s,c=K){
 frame(g,x,y,s,a,()=>{
  let d='M-123 24 Q-14 -75 118 3 M69 -55 L122 4 L48 26';
  ink(g,d,25,c===K?W:K);ink(g,d,12,c)
 })
}
function neuron(g,r,offset,flip=1){
 const rand=rnd(482);
 g.save();g.scale(flip,1);
 for(let j=0;j<9;j++){
  let a=.79+j*.576,rad=r*(1.1+.61*rand());
  frame(g,0,0,1,a,()=>{
   const p='M16 0 Q75 -47 '+rad*.62+' 7 T'+rad+' -15';
   ink(g,p,22,W);ink(g,p,10,K);
   for(let i=0;i<3;i++){
    const x=rad*(.42+.17*i),d='M'+x+' 7 q17 '+(i%2?44:-31)+' '+(rand()*42+20)+' '+(i%2?69:-72);
    ink(g,d,12,W);ink(g,d,5,K)
   }
   point(g,rad,-15,10,K,W,5)
  })
 }
 const p=spikes(g,0,0,114,11,24,.44);path(g,p,W,W,19);path(g,p,K);
 point(g,0,0,43,W);point(g,0,0,32,dots,K,3);point(g,7,-2,14+3*sin(offset*11),K);
 g.restore()
}
function starMoon(g,t){
 let moon=surface(630,630);moon.translate(315,315);const d=new Path2D();d.arc(0,0,288,0,T);path(moon,d,W);
 const p=rnd(42);
 clip(moon,d,()=>{
  path(moon,d,dots);
  for(let i=0;i<65;i++){let x=p()*585-289,y=p()*580-290,r=6+pow(p(),3)*46;
   point(moon,x,y,r,K);point(moon,x+r*.18,y+r*.13,r*.88,'#bbb');point(moon,x+r*.18,y+r*.13,r*.88,dots)
  }
  point(moon,360-347*ramp(t,0,.85),-55+50*t,282,K)
 });
 point(g,10,9,308,'#0008');point(g,0,0,305,W);
 g.drawImage(moon.canvas,-315,-315);
 for(let j=0;j<4;j++){
   const a=1.36*j+t*.4;ray(g,300*cos(a),300*sin(a),32+18*sin(t*8+j),.28,W)
 }
}
function eyelid(g,t,sec,rem,closing){
 const openness=closing?1-.998*ramp(t,.67,.95):.12+.88*ramp(t,.028,.27)-.93*(ramp(t,.51,.58)-ramp(t,.58,.65));
 boom(g,t,sec,rem,()=>{
   frame(g,0,0,1,0,()=>{g.scale(1,.79);burst(g,t,423,46,62)});
   eye(g,t,openness,closing?35*sin(t*5):-58+126*ramp(t,.22,.47)-72*ramp(t,.66,.84));
   for(let i of [-1,1]){ray(g,320*i,-225*i,54+sin(t*9)*9,.1);ray(g,382*i,-163*i,20,-.2)}
 },closing?.1:-.13,699)
}
scene('sight',0,(g,t,s,r)=>eyelid(g,t,s,r,false));
scene('blind',2,(g,t,s,r)=>eyelid(g,t,s,r,true));
scene('pulse',1,(g,t,s,r)=>{
 boom(g,t,s,r,()=>{
   const beat=pow(.5-.5*cos(t*T*2.4),10);
   burst(g,t,313+31*beat,35,5);
   frame(g,20,58,1+.088*beat,-.08,()=>heart(g,t));
   for(let side of [-1,1])frame(g,side*(339+21*beat),-70+40*side,.69+beat*.17,side*.24,()=>bolt(g,0,0,1,0))
 },.14,671)
});
scene('minds',2,(g,t,s,r)=>{
 for(const i of [-1,1])frame(g,-i*574*(1-pop((s-(i>0?.1:.21))/.43)),0,1,0,()=>profile(g,i,t));
 const bob=pop((s-.49)/.29);
 if(bob>0)frame(g,540+26*sin(t*T),359+12*cos(8*t),bob*.78,.09*sin(6*t),()=>thought(g));
 for(let i=-1;i<=1;i++)point(g,540+i*30,713,Math.max(.01,ramp(t,.2,.31)*(7.4+2.8*sin(t*15-i*1.5))),W)
});
scene('cells',0,(g,t,s,r)=>{
 for(let j=0;j<2;j++)frame(g,j?930:142,413+44*j,.73,j?3.2:0,()=>neuron(g,185,t));
 frame(g,540,459,.62*pop((s-.02)/.29),-.12+.1*t,()=>brain(g));
 for(let i=0;i<2;i++)frame(g,i?918:157,1314+19*sin(t*6+i),.83,i?3.14:0,()=>neuron(g,195,t));
 frame(g,540,1302,.88,.1,()=>bolt(g,0,0,1,0));
});
scene('signal',1,(g,t,s,r)=>{
 const w=ramp(t,.13,.74);
 for(let i of [-1,1])frame(g,540+i*(338-52*w),663+58*i,1.04+.13*w,.03*sin(8*t+i),()=>neuron(g,218,t,-i));
 for(let i=-1;i<=1;i++){
  const pts=[];
  for(let j=0;j<=22;j++){let u=j/22;pts.push([270+540*u,603+122*u+29*i*sin(u*3.14)+sin(9*u+t*7)*24])}
  const z=new Path2D();pts.forEach(([x,y],j)=>j?z.lineTo(x,y):z.moveTo(x,y));ink(g,z,14,W);ink(g,z,6,K)
 }
 for(let k=0;k<6;k++){
  const u=(t*1.7+k/6)%1;point(g,282+510*u,601+122*u+sin(9*u+t*7)*24,11,W,K,5)
 }
 frame(g,540,442,.88*pop(s/.34),.21,()=>bolt(g,0,0,1,0));
 for(let j=0;j<5;j++){const u=(t+j*.2)%1;ray(g,360+330*u,841+48*sin(j*4+t*8),18+j*4,.16)}
});
scene('eclipse',2,(g,t,s,r)=>{
 boom(g,t,s,r,()=>{
  frame(g,0,0,1,.15*t,()=>{burst(g,t,343,46,144);path(g,spikes(g,0,0,405,25,953,.24),W)});
  starMoon(g,t)
 },-.12,670)
});
scene('emergence',1,(g,t,s,r)=>{
 boom(g,t,s,r,()=>{
  burst(g,t,334,31,212);frame(g,0,0,1.25,0,()=>chip(g,t,true));
  for(let i of [-1,1])bolt(g,391*i,40*i,.91, .16*i+.1*sin(t*9))
 },-.19,656)
});
sticker('halo',(g,t)=>{
 for(let i of [-1,1]){
  frame(g,i*381,-300+16*sin(t*5),.78+.1*sin(6*t+i),.27*i,()=>bolt(g,0,0,1,0));
  mark(g,i*340,7,i===1?-.4:Math.PI+.4,1.05+.15*cos(6*t));
  ray(g,248*i,-418,31+12*cos(t*9),.19,W)
 }
});
sticker('processor',(g,t)=>{
 frame(g,0,0,.86,-.13+.18*t,()=>chip(g,t));
 for(let i of [-1,1]){mark(g,i*240,0,i===1?0:Math.PI,.98);ray(g,i*337,-130,41+sin(t*9)*13,.24)}
});
function compare(g,t){
 frame(g,-254,0,.46,-.21+.11*t,()=>chip(g,t));
 frame(g,239,0,.37,.17-.16*t,()=>brain(g));
 frame(g,0,0,.81*pop(t/.29),-.12,()=>{
  const d='M-61 -25 H61 M-61 24 H61 M43 -73 L-47 73';ink(g,d,36,W);ink(g,d,17,K)
 })
}
sticker('split',compare);
sticker('reflection',(g,t)=>{
 frame(g,0,0,.445,-.04,()=>eye(g,t,1-.95*pow(.5+.5*cos(t*9+1),14),92*sin(t*6),false));
 for(let i of [-1,1])mark(g,i*217,-6,i===1?0:Math.PI,.63)
});
sticker('thought',(g,t)=>{
 let a=ramp(t,.42,.56);if(a<1)frame(g,-283*a,0,.83*(1-a),.1*sin(t*9)-.54*a,()=>thought(g));
 if(a>0)frame(g,(1-a)*294,0,.49*a,-.15+.12*a,()=>brain(g));
 for(let i of [-1,1])arrow(g,i*282,0,i<0?-.16:Math.PI+.13,.67)
});
sticker('synapse',(g,t)=>{
 for(let i of [-1,1])frame(g,i*253,0,.44,.05,()=>neuron(g,168,t,-i));
 bolt(g,167*sin((t-.5)*3),0,.7,.16)
});
function reaction(g,t,s,short){
 const when=short?.867:.603,flip=ramp(t,when-.035,when+.035),appear=short?1:ramp(t,.368,.418);
 if(appear<1)frame(g,0,0,.41*(1-appear),-.08,()=>brain(g));
 if(appear>.001)frame(g,0,0,.715*appear,-.095+.16*flip,()=>{
  smile(g,t,flip,flip>.5);
  if(flip>.5){bolt(g,2,-5,.41,.06);for(let i of [-1,1])bolt(g,i*300,0,.49,.3*i)}
  else for(let j of [-1,1])mark(g,j*226,-20,j===1?-.11:Math.PI+.11,.72)
 })
}
sticker('feeling',(g,t,s)=>reaction(g,t,s,false));
sticker('choice',(g,t,s)=>reaction(g,t,s,true));
sticker('echo',(g,t)=>{
 frame(g,0,0,.43,.1,()=>eye(g,t,.68+.28*sin(6*t),45*sin(t*8),true));
 bolt(g,-250,-15,.52,-.21);bolt(g,250,12,.52,.12)
});

}
})();
