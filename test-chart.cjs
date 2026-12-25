const fs=require('node:fs'),assert=require('node:assert/strict');
const model=fs.readFileSync('app/model.js','utf8'),chartJs=fs.readFileSync('chart.js','utf8'),layoutJs=fs.readFileSync('layouts.js','utf8'),sidesJs=fs.readFileSync('sides.js','utf8');
let W=1200,H=720,map={},focus;
class Element {
 constructor(id){this.id=id;this.events={};this.attrs={};this.children=[];this.style={};if(id)map[id]=this}
 isConnected=true;
 setAttribute(k,v){this.attrs[k]=v}
 addEventListener(k,f){(this.events[k]??=[]).push(f)}
 dispatchEvent(e){(this.events[e.type]||[]).forEach(fn=>fn(e))}
 focus(){focus=this}
 get clientWidth(){return W}
 get clientHeight(){return H}
 getBoundingClientRect(){return {top:0,left:0}}
 querySelectorAll(cls){return this.children}
 querySelector(){return this.child??=new Element()}
 getContext(){return {measureText:s=>({width:s.length*7.8})}}
 set innerHTML(s){this.html=s;
  if(this.id==='main'){
   for(const [,id] of s.matchAll(/ id="([^"]+)"/g))new Element(id);
   for(const m of s.matchAll(/<g data-act="person:([^"]+)"/g)){const e=new Element();e.key=m[1];map.chart.children.push(e)}
  }
  if(this.id==='viewer'){new Element('reading');this.children=[new Element(),new Element(),new Element()];this.children.forEach((v,i)=>v.dataset={camera:['minus','fit','plus'][i]})}
 }
 set outerHTML(s){new Element('sheet');new Element('picture')}
 showModal(){this.open=true}
 close(){this.open=false;this.onclose()}
 replaceChildren(){this.children=[]}
 hasPointerCapture(){return false}
 setPointerCapture(){}
}
class ResizeObserver { observe(){} disconnect(){} }
const window={matchMedia:()=>({matches:true}),addEventListener(){}},document={getElementById:id=>map[id],createElement:()=>new Element(),querySelector:()=>new Element()};
class Image {naturalWidth=2400;naturalHeight=3600;set src(s){this.onload()}}
const requestAnimationFrame=f=>f(performance.now()+300),cancelAnimationFrame=()=>{};
const icon=s=>s,btn=(a,b)=>'<button data-act="'+a+'">'+b+'</button>';
const main=new Element('main'),viewer=new Element('viewer');
const siteConfig=JSON.parse(fs.readFileSync('family.config.json','utf8'));
const D0=JSON.parse(fs.readFileSync('sample-data/archive.json','utf8'));
eval(model+'\n'+layoutJs+'\n'+sidesJs+'\n'+chartJs+'\n'+`
 const r=(top,bottom)=>({top,bottom});
 assert.deepEqual(clearBand([],500),r(0,500));
 assert.deepEqual(clearBand([r(-60,-6),r(0,0),r(14,64),r(67,110),r(440,490)],500),r(110,440));
 D=D0;apply(empty());
 const ancestorIds=new Set(['s']);for(const k of ancestorIds)for(const p of people[k].parents)if(p)ancestorIds.add(p);
 for(const viewport of [[320,443],[390,711],[768,891],[1024,700],[1440,880],[660,296]]){
   [W,H]=viewport;
   for(mode of ['tree','graph','pedigree','fan']){
     chosen='s';trace=null;chart();
     const svg=map.chart,cam=familyCamera;assert.equal(svg.children.length,mode==='graph'||mode==='tree'?Object.keys(people).length:ancestorIds.size);
     assert.ok(!main.html.includes('undefined'));assert.ok(!main.html.includes('NaN'));
     const initial=cam.state.z;chartAction('chart','plus');assert.ok(cam.state.z>initial);
     chartAction('chart','minus');assert.ok(Math.abs(cam.state.z-initial)<.001);
     chartAction('chart','fit');assert.ok(cam.state.z>0);
     const before={...cam.state};
     function ev(id,x,y){return {button:0,pointerId:id,clientX:x,clientY:y}}
     svg.onpointerdown(ev(1,120,150));svg.onpointermove(ev(1,150,190));
     assert.ok(cam.state.x<before.x&&cam.state.y<before.y);
     svg.onpointerdown(ev(2,250,190));svg.onpointermove(ev(2,350,190));
     assert.ok(cam.state.z>before.z);svg.onpointerup(ev(2));svg.onpointerup(ev(1));
     const event=(key,t)=>({key,target:t,type:'keydown',preventDefault(){this.defaultPrevented=true}});
     const z=cam.state.z;svg.dispatchEvent(event('+',svg));assert.ok(cam.state.z>z);
     const root=svg.children.find(i=>i.key==='s');
     focus=null;
     for(const key of ['ArrowLeft','ArrowUp','ArrowDown','ArrowRight'])svg.dispatchEvent(event(key,root));
     assert.ok(focus&&focus!==root);
     const current={...cam.state};chart(false);assert.ok(Math.abs(current.z-familyCamera.state.z)<.01);
     chartStop();
   }
 }
 console.log('All 24 chart configurations passed zoom, fit, pan, pinch, roving and retained zoom checks');
 for(mode of ['tree','graph']){
   trace=findPath('s','reed');chart(true);const count=main.html.match(/class="tie[^"]* route"/g)?.length;
   assert.equal(count,trace.length-1);
 }
 console.log('Route highlight and reset passed');
 trace=null;chosen='s';
 for(side of ['paternal','maternal'])for(mode of ['tree','graph','pedigree','fan']){
   chart();assert.deepEqual(new Set(map.chart.children.map(n=>n.key)),new Set(side==='paternal'?['s','a','g','lumen']:['s','co','reed','ivar']));
 }
 side='both';console.log('Side filter passed in every chart');
 viewImage('data:image/png;base64,AAAA','Viewer test');assert.ok(viewer.open && readerCamera.state.z>0);viewer.close();assert.ok(!viewer.open && !readerCamera);
 D={...D0,people:{},relationships:[],library:[]};apply(empty());chart();
 assert.match(main.html,/Import a GEDCOM/);
 console.log('Viewer initialisation, disposal and empty archive passed');
`)
