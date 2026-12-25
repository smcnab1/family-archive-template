const fs=require('node:fs'),assert=require('node:assert/strict');
const model=fs.readFileSync('app/model.js','utf8'),chartJs=fs.readFileSync('chart.js','utf8'),layoutJs=fs.readFileSync('layouts.js','utf8'),sidesJs=fs.readFileSync('sides.js','utf8'),browseJs=['records.js','browse.js','stories.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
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
 querySelectorAll(cls){return this.id==='viewer'?[]:this.children}
 querySelector(){return this.child??=new Element()}
 getContext(){return {measureText:s=>({width:s.length*7.8})}}
 set innerHTML(s){this.html=s;
  if(this.id==='main'){
   for(const [,id] of s.matchAll(/ id="([^"]+)"/g))new Element(id);
   for(const m of s.matchAll(/<g data-act="person:([^"]+)"/g)){const e=new Element();e.key=m[1];map.chart.children.push(e)}
  }
  for(const [,id] of s.matchAll(/ id="([^"]+)"/g))if(this.id!=='main')new Element(id);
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
const icon=s=>s,btn=(a,b,c,aria)=>'<button data-act="'+a+'"'+(aria?' aria-label="'+aria+'"':'')+'>'+b+'</button>';
const main=new Element('main'),viewer=new Element('viewer');
const siteConfig=JSON.parse(fs.readFileSync('family.config.json','utf8'));
const D0=JSON.parse(fs.readFileSync('sample-data/archive.json','utf8'));
eval(model+'\n'+layoutJs+'\n'+sidesJs+'\n'+browseJs+'\n'+chartJs+'\n'+`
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
 trace=null;chosen='s';mode='tree';[W,H]=[1440,800];
 assert.match(main.html,/aria-label="Re-centre on core family"/);assert.match(main.html,/aria-label="Fit all 7 people"/);
 // 600 made-up people: a wide row of cousins hanging off four generations of ancestors.
 const big={root:{name:'Root Test',parents:['a1','b1'],refs:[]}},links=[];
 for(let g=1;g<5;g++)for(const l of ['a','b'])big[l+g]={name:l+g+' Test',parents:[g<4?l+(g+1):null,null],refs:l==='a'&&g===3?['Z1']:[]};
 for(let i=0;Object.keys(big).length<600;i++)big['c'+i]={name:'Cousin '+i,parents:[i%2?'a3':'b4',null],refs:[]};
 for(const [id,p] of Object.entries(big))for(const to of p.parents)if(to)links.push({type:'parent',from:id,to,tentative:false,assessment:'',refs:[]});
 D={...D0,people:big,relationships:links,library:[{id:'Z1',title:'Test'}],branches:[['Test branch','',' Z1']]};apply(empty());chosen='root';
 for(const [w,h] of [[1440,800],[390,640]])for(mode of ['tree','graph','pedigree','fan']){
   [W,H]=[w,h];chart(true);
   const cam=familyCamera,start={...cam.state},at=(n)=>Math.abs(n.x-cam.state.x)*cam.state.z<=W/2&&Math.abs(n.y-cam.state.y)*cam.state.z<=H/2;
   const nodes=layout(mode,people,edges,'root').nodes,by=new Map(nodes.map(n=>[n.id,n]));
   assert.ok(start.z>=READABLE&&start.z<=1,mode+' opens at '+start.z);assert.ok(at(by.get('root')),mode);
   if(mode==='pedigree'){
     // Whole cards, not only their centres.
     const whole=n=>(Math.abs(n.x-cam.state.x)+98)*cam.state.z<=W/2&&(Math.abs(n.y-cam.state.y)+38)*cam.state.z<=H/2;
     const seen=(W>650?['root','a1','b1','a2','b2']:['root','a1','b1']).map(id=>map.chart.children.findIndex(c=>c.key===id));
     const drawn=layout(mode,people,edges,'root',W>650?78:24).nodes;
     for(const i of seen)assert.ok(whole(drawn[i]),'Pedigree opens on '+drawn[i].id);
     chartAction('chart','fit');chartAction('chart','core');for(const k of 'xyz')assert.ok(Math.abs(cam.state[k]-start[k])<.01,'Re-centre returns to the pedigree opening view');
   }
   if(mode==='tree'&&W<=650)for(const id of ['a2','b2'])assert.ok((by.get(id).y-38-cam.state.y)*cam.state.z>=-H/2,'A phone never cuts the grandparents off at the top');
   if(mode==='tree'){
     chartAction('chart','fit');assert.ok(cam.state.z<.2,'Fit all is the only way to see everyone at once');
     $('jump').onchange({target:{value:'g3'}});
     assert.ok(cam.state.z>=READABLE);assert.ok(at(by.get('a3'))||at(by.get('b3')),'A generation jump lands on a direct ancestor');
     $('jump').onchange({target:{value:'b0'}});assert.ok(cam.state.z>=READABLE&&at(by.get('a3')),'A branch jump lands on its people');
     $('jump').onchange({target:{value:''}});
     assert.ok(main.html.includes('Grandparents ('+nodes.filter(n=>n.depth===2).length+')'));assert.match(main.html,/Test branch \\(1\\)/);
     chartAction('chart','core');for(const k of 'xyz')assert.ok(Math.abs(cam.state[k]-start[k])<.01,'Re-centre returns to the opening view');
   }
 }
 assert.deepEqual([1,2,3,4,5,-1,-4].map(d=>generationName(d,'Root')),['Parents','Grandparents','Great-grandparents','2× great-grandparents','3× great-grandparents','Children','2× great-grandchildren']);
 console.log('A 600 person tree opens at a readable size, and every jump stays readable');
 D=D0;apply(empty());chosen='s';[W,H]=[660,296];
 for(side of ['paternal','maternal'])for(mode of ['tree','graph','pedigree','fan']){
   chart();assert.deepEqual(new Set(map.chart.children.map(n=>n.key)),new Set(side==='paternal'?['s','a','g','lumen']:['s','co','reed','ivar']));
 }
 side='both';console.log('Side filter passed in every chart');
 viewImages([{url:'data:image/png;base64,AAAA',title:'Viewer test'}]);assert.ok(viewer.open && readerCamera.state.z>0);viewer.close();assert.ok(!viewer.open && !readerCamera);
 D={...D0,people:{},relationships:[],library:[]};apply(empty());chart();
 assert.match(main.html,/Import a GEDCOM/);
 console.log('Viewer initialisation, disposal and empty archive passed');
`)
