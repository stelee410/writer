function typewriterSample(rate,kind,variation=1){
 const sample=new Float32Array(Math.ceil(rate*(kind==='return'?.43:.10)));
 function impact(start,decay,level,tones){
  const first=Math.round(start*rate);
  const length=Math.min(sample.length-first,Math.ceil(decay*rate*8));
  let previousNoise=0;
  for(let i=0;i<length;i++){
   const time=i/rate, noise=Math.random()*2-1;
   const click=(noise-previousNoise*.72)*Math.exp(-time/(decay*.28));
   const metal=tones.reduce((sum,[frequency,weight])=>sum+weight*Math.sin(2*Math.PI*frequency*variation*time),0);
   sample[first+i]+=level*(click*.45+metal*Math.exp(-time/decay));
   previousNoise=noise;
  }
 }
 if(kind==='return'){
  const feedDuration=.18, bellStart=.14;
  const smoothing=1-Math.exp(-2*Math.PI*900/rate);
  let friction=0;
  // Shape the roller noise as one continuous movement.
  for(let i=0;i<Math.round(rate*feedDuration);i++){
   const t=i/rate, progress=t/feedDuration;
   friction+=smoothing*(Math.random()*2-1-friction);
   const motion=Math.sin(Math.PI*progress)**1.5;
   const ridges=.84+.16*Math.cos(2*Math.PI*(56*progress-19*progress**2));
   sample[i]+=.29*motion*ridges*friction;
  }
  impact(.176,.014,.27,[[185,.70],[390,.28],[850,.08]]);
  for(let i=Math.ceil(bellStart*rate);i<sample.length;i++){
   const t=i/rate-bellStart;
   const fade=Math.min(1,t/.005,(sample.length-i)/(.035*rate));
   sample[i]+=fade*(.070*Math.sin(2*Math.PI*1120*t)*Math.exp(-t/.063)
    +.018*Math.sin(2*Math.PI*2075*t)*Math.exp(-t/.030));
  }
 }else{
  const heavy=kind==='backspace';
  impact(0,.006,.54,[[heavy?250:395,.55],[heavy?860:1270,.26],[2420,.21]]);
  impact(.005,.003,.34,[[820,.32],[2150,.48],[3600,.16]]);
  impact(.035,.005,.19,[[337,.55],[1300,.26],[2250,.13]]);
 }
 return sample;
}


let ctx,out,bank=new Map();
export let volume=.35;
export function setVolume(v){volume=v;if(out)out.gain.value=v}
// WebKit only lets audio start inside a user gesture. Call this from key/pointer handlers so
// the context is running by the time a typed character is struck a few frames later.
export function unlock(){
 try{
  if(!ctx){ctx=new(window.AudioContext||window.webkitAudioContext)();out=ctx.createGain();out.gain.value=volume;out.connect(ctx.destination)}
  if(ctx.state!=='running')ctx.resume().catch(()=>{});
 }catch{}
}
export function sound(kind='key'){
 try{
  if(!ctx){ctx=new(window.AudioContext||window.webkitAudioContext)();out=ctx.createGain();out.gain.value=volume;out.connect(ctx.destination)}
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  if(!bank.has(kind))bank.set(kind,(kind==='key'?[.9,.95,1,1.04,1.09]:[1]).map(v=>{const s=typewriterSample(ctx.sampleRate,kind,v),b=ctx.createBuffer(1,s.length,ctx.sampleRate);b.copyToChannel(s,0);return b}));
  const list=bank.get(kind),src=ctx.createBufferSource();src.buffer=list[Math.floor(Math.random()*list.length)];src.connect(out);src.start();
 }catch{}
}
