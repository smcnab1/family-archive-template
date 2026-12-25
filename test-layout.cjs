const assert=require('node:assert/strict'),fs=require('node:fs');
const {people,relationships:edges}=JSON.parse(fs.readFileSync('sample-data/archive.json','utf8'));
const layout=new Function(fs.readFileSync('layouts.js','utf8')+';return layout')();
const ids=Object.keys(people);
for(const mode of ['tree','graph','fan','pedigree']){
 const {nodes,edges:links,bounds}=layout(mode,people,edges,'s');
 if(mode==='graph'){
   const by=new Map(nodes.map(n=>[n.id,n]));
   let clearance=Infinity;
   for(const link of links){
     const a=by.get(link.from),b=by.get(link.to),m=link.d.match(/Q([-0-9.]+),([-0-9.]+)/);
     const q=m?{x:Number(m[1]),y:Number(m[2])}:{x:(a.x+b.x)/2,y:(a.y+b.y)/2};
     for(let j=0;j<=50;j++) {
       const t=j/50,x=a.x*(1-t)**2+2*q.x*t*(1-t)+b.x*t*t,y=a.y*(1-t)**2+2*q.y*t*(1-t)+b.y*t*t;
       for(const n of nodes) if(n!==a&&n!==b)clearance=Math.min(clearance,Math.hypot(x-n.x,y-n.y));
     }
   }
   console.log('Graph path clearance',clearance);
   assert.ok(clearance>27);
 }
 for(const id of ids){
   const {nodes,edges:links,bounds}=layout(mode,people,edges,id);
   const ns=new Map(nodes.map(n=>[n.id,n]));assert.equal(ns.size,nodes.length);assert.ok(ns.has(id));
   if(mode==='tree'||mode==='graph'){assert.equal(ns.size,ids.length);assert.equal(links.length,edges.length)}
   else {
     const ancestors=new Set([id]);
     for(const v of ancestors)for(const p of people[v].parents)if(p)ancestors.add(p);
     assert.deepEqual(ancestors,new Set(ns.keys()));
   }
   for(const n of nodes){
     assert.ok(n.x>=bounds.x-.01 && n.x<=bounds.x+bounds.width+.01 && n.y>=bounds.y-.01 && n.y<=bounds.y+bounds.height+.01);
     if(mode==='fan')assert.ok(n.path&&!/NaN|undefined/.test(n.path));
     else if(mode==='tree'||mode==='pedigree')for(const b of nodes)if(n!==b)assert.ok(Math.abs(n.x-b.x)>=196||Math.abs(n.y-b.y)>=76);
   }
   for(const l of links)assert.ok(ns.has(l.from)&&ns.has(l.to)&&!(/NaN|undefined/.test(l.d)));
 }
 const alone=layout(mode,{s:people.s},edges,'s');
 assert.deepEqual(alone.nodes.map(n=>n.id),['s']);assert.equal(alone.edges.length,0);
 assert.ok(Object.values(alone.bounds).every(Number.isFinite)&&alone.bounds.width>0&&alone.bounds.height>0);
 const detached=layout(mode,{...people,unlinked:{name:'Unlinked',parents:[null,null]}},edges,'unlinked');
 assert.ok(detached.nodes.some(n=>n.id==='unlinked'));
 console.log(mode, ids.length,'focus targets passed. Default view:',nodes.length,'people and',links.length,'links.');
}

// Six full generations of invented ancestors, with gaps, so columns of very different heights meet.
{
 const big={},links=[];
 const add=(id,g)=>{big[id]={parents:[null,null]};if(g<9&&(g<5||id.length*7%3||id.endsWith('a')))for(const [i,l] of ['a','b'].entries()){big[id].parents[i]=id+l;links.push({type:'parent',from:id,to:id+l});add(id+l,g+1)}};
 add('r',0);
 for(const gap of [24,78]){
  const {nodes,edges:drawn}=layout('pedigree',big,links,'r',gap),at=new Map(nodes.map(n=>[n.id,n]));
  assert.ok(nodes.length>200);assert.equal(nodes.length,Object.keys(big).length);
  for(const id of ['ra','rb','raa','rbb'])assert.ok(Math.abs(at.get(id).y-at.get('r').y)<=150&&at.get(id).x<=2*(196+gap)+at.get('r').x,'Parents and grandparents stay beside the root');
  for(const a of nodes)for(const b of nodes)if(a!==b)assert.ok(Math.abs(a.x-b.x)>=196||Math.abs(a.y-b.y)>=76,'Cards never overlap');
  // Vertical line segments from different families must not touch, or the drawing would suggest a wrong parent.
  const runs=drawn.map(l=>({from:l.from,x:Number(l.d.match(/Q([-\d.]+),/)?.[1]),ys:[at.get(l.from).y,at.get(l.to).y].sort((a,b)=>a-b)})).filter(r=>!Number.isNaN(r.x));
  for(const a of runs)for(const b of runs)if(a.from!==b.from&&Math.abs(a.x-b.x)<2)assert.ok(a.ys[1]<b.ys[0]||b.ys[1]<a.ys[0],a.from+' and '+b.from);
 }
 console.log('A large pedigree keeps the first generations together, without overlapping cards or lines');
}
