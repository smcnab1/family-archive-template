// All coordinates are world-space centres. Edges point from child to parent.
// Keep names, evidence and other personal information out of the layout cache.
// Column gap is the space between generations in pedigree view.
function layout(mode, people, edges, focus, columnGap=78) {
  const ids = Object.keys(people), first = ids[0];
  if (!ids.length) return { nodes:[], edges:[], bounds:{x:0,y:0,width:1,height:1} };
  if (!ids.includes(focus)) focus = first;
  const by = new Map(ids.map(id => [id, {id,x:0,y:0,depth:0,branch:0}]));
  const ns = [...by.values()];
  const lookup = () => new Map(ns.map(n => [n,[]]));
  const above=lookup(), adjacent=lookup();
  const links=[];
  for (const e of edges) {
    const a=by.get(e.from), b=by.get(e.to);
    if (!a || !b || a===b) continue;
    const gap = e.type==='parent' ? 1 : e.type==='granddaughter' || e.type==='grandchild' ? -2 : 0;
    if (gap===1 && !above.get(a).includes(b)) above.get(a).push(b);
    adjacent.get(a).push([b,gap]);
    adjacent.get(b).push([a,-gap]);
    links.push({a,b,e});
  }
  const children=lookup(), roots=[], seen=new Set();
  let colour=0;
  for (const root of [by.get(first), ...ns]) {
    if (seen.has(root)) continue;
    roots.push(root); seen.add(root);
    const q=[root];
    for (const n of q) {
      for (const [other,gap] of adjacent.get(n)) {
        if (seen.has(other)) continue;
        other.depth=n.depth+gap;
        other.branch=n.branch || (other.depth===3 ? (colour++%4)+1 : 0);
        children.get(n).push(other); seen.add(other); q.push(other);
      }
    }
  }
  const mean = a => a.reduce((sum,x)=>sum+x,0)/a.length;
  const number = x => Math.round(x*100)/100;
  const point = (x,y) => number(x)+','+number(y);
  const straight = (a,b) => 'M'+point(a.x,a.y)+'L'+point(b.x,b.y);
  const line = pts => {
    const p=pts.filter(([x,y],i)=>!i || x!==pts[i-1][0] || y!==pts[i-1][1]);
    let path='M'+point(...p[0]);
    for (let i=1;i<p.length-1;i++) {
      const [x,y]=p[i];
      const delta=([a,b])=>[a-x,b-y], u=delta(p[i-1]),v=delta(p[i+1]);
      const r=Math.min(9,Math.hypot(...u)/2,Math.hypot(...v)/2);
      const cut=([dx,dy])=>point(x+r*Math.sign(dx),y+r*Math.sign(dy));
      path+='L'+cut(u)+'Q'+point(x,y)+' '+cut(v);
    }
    return path+'L'+point(...p[p.length-1]);
  };
  let nodes=ns, visible=links, path=straight;
  const bounds = [];
  const mark = (x,y,w=0,h=0) => bounds.push([x-w,y-h,x+w,y+h]);
  if (mode==='fan' || mode==='pedigree') {
    // Follow direct parents only. A shared ancestor appears once with both
    // incoming links in pedigree view; never infer parents from siblings.
    const root=by.get(focus), branch=lookup(), order=[root], known=new Set(order);
    root.depth=0;
    for (const n of order) {
      for (const parent of above.get(n)) {
        if (known.has(parent)) continue;
        parent.depth=n.depth+1; branch.get(n).push(parent); order.push(parent); known.add(parent);
      }
    }
    nodes=order;
    visible=links.filter(({a,b,e})=>known.has(a)&&known.has(b)&&e.type==='parent');
    const weight=new Map();
    const weigh=last=>{
      for (const n of order.slice().reverse()) {
        const p=n.depth<last?branch.get(n):[];
        weight.set(n,Math.max(1,p.reduce((sum,m)=>sum+weight.get(m),0)));
      }
    };
    weigh(Infinity);
    if (mode==='pedigree') {
      // A small pedigree is centred on its ancestors. In a large one that would push the parents thousands of
      // pixels apart, so only the first generations are, and each later column packs as close as it can.
      const near=weight.get(root)<=8?Infinity:2;
      weigh(near);
      const start=new Map([[root,0]]), first=order.filter(n=>n.depth<=near);
      for (const n of first) {
        let take=start.get(n);
        for (const p of branch.get(n)) {start.set(p,take);take+=weight.get(p);}
      }
      for (const n of first.reverse()) {
        const p=n.depth<near?branch.get(n):[];
        n.y=p.length ? mean(p.map(m=>m.y)) : start.get(n)*100;
      }
      const column=depth=>order.filter(n=>n.depth===depth), lane=new Map();
      let left=0;
      for (let depth=0,row=column(0);row.length;row=column(++depth)) {
        const homes=row.filter(n=>branch.get(n).length);
        if (depth>=near) {
          const runs=[];let used=0;
          for (const n of homes) {
            const p=branch.get(n);
            runs.push({at:n.y-(used+p.length/2)*100,size:1,homes:[[n,used]]});used+=p.length;
            while (runs.length>1 && runs.at(-1).at<runs.at(-2).at) {
              const b=runs.pop(),a=runs.at(-1);
              a.at=(a.at*a.size+b.at*b.size)/(a.size+b.size);a.size+=b.size;a.homes.push(...b.homes);
            }
          }
          for (const run of runs) for (const [n,slot] of run.homes) branch.get(n).forEach((p,i)=>{p.y=run.at+(slot+i+.5)*100});
        }
        // Families whose lines pass each other each get their own lane, so no line suggests a wrong parent.
        let lanes=1;
        for (const n of homes) lane.set(n,0);
        // Lines that rise are read from the top down. Lines that fall are the same thing upside down.
        for (const [flip,list] of [[1,homes],[-1,homes.slice().reverse()]]) {
          let last=null;
          for (const n of list) {
            const y=n.y*flip, ys=branch.get(n).map(p=>p.y*flip);
            if (mean(ys)>y-.01) {last=null;continue;}
            if (last && last.y*flip>=Math.min(...ys)-22) lane.set(n,lane.get(last)+1);
            lanes=Math.max(lanes,lane.get(n)+1);last=n;
          }
        }
        const gap=Math.max(columnGap,(lanes+1)*8);
        for (const n of row) {n.x=left;if(lane.has(n))lane.set(n,left+98+gap*(lane.get(n)+1)/(lanes+1));}
        left+=196+gap;
      }
      path=(a,b)=>{
        const x=branch.get(a).includes(b)?lane.get(a):(a.x+b.x)/2;
        return line([[a.x+98,a.y],[x,a.y],[x,b.y],[b.x-98,b.y]]);
      };
    } else {
      const polar=(r,t)=>point(r*Math.cos(t),r*Math.sin(t));
      const start=-Math.PI*4/3, end=Math.PI/3;
      const spans=new Map([[root,[start,end]]]);
      const inner=88, step=144;
      for (const n of order) {
        const [lo,hi]=spans.get(n), span=hi-lo, angle=(lo+hi)/2;
        let cursor=lo;
        for (const p of branch.get(n)) {
          const next=cursor+span*weight.get(p)/weight.get(n);
          spans.set(p,[cursor,next]);cursor=next;
        }
        if (n===root) {
          n.path='M-84,0A84,84 0 1 0 84,0A84,84 0 1 0 -84,0Z';
          n.rotation=0;n.labelWidth=138;mark(0,0,84,84);continue;
        }
        const r=inner+(n.depth-1)*step,R=r+step-4,mid=(r+R)/2;
        const gap=Math.min(2/mid,span/5),a=lo+gap,b=hi-gap,large=b-a>Math.PI ? 1 : 0;
        n.path='M'+polar(r,a)+'L'+polar(R,a)+'A'+R+','+R+' 0 '+large+' 1 '+polar(R,b)
          +'L'+polar(r,b)+'A'+r+','+r+' 0 '+large+' 0 '+polar(r,a)+'Z';
        n.x=mid*Math.cos(angle);n.y=mid*Math.sin(angle);
        n.rotation=number(((angle*180/Math.PI+450)%180)-90);
        n.labelWidth=116;
        n.labelHeight=Math.min(100,2*r*Math.sin(Math.min(Math.PI/2,(b-a)/2)));
        for (const t of [a,b,-Math.PI,-Math.PI/2,0]) if(t>=a && t<=b) {
          mark(R*Math.cos(t),R*Math.sin(t));mark(r*Math.cos(t),r*Math.sin(t));
        }
      }
      // The annuli encode the parent relationship. Expose edge metadata for
      // confidence styling, with no line running through each person's name.
      path=()=> 'M0,0';
    }
  } else if (mode==='graph') {
    // Deterministic force layout. Start in family sectors and stay stable on
    // selection. Retain every disconnected component without inventing links.
    const signature=JSON.stringify([ids,edges.map(e=>[e.from,e.to,e.type])]);
    if (layout.cache?.signature===signature) {
      ns.forEach((v,i)=>{[v.x,v.y]=layout.cache.coords[i]});
    } else {
      const mass=new Map(), work=[...roots], intervals=new Map();
      for (const n of work) work.push(...children.get(n));
      for (const n of work.reverse()) mass.set(n,1+children.get(n).reduce((s,c)=>s+mass.get(c),0));
      function spread(group,lo,hi,level) {
        const total=group.reduce((s,n)=>s+mass.get(n),0);
        let cursor=lo;
        for(const n of group) {
          const w=(hi-lo)*mass.get(n)/total,angle=cursor+w/2;
          n.x=level*133*Math.cos(angle);n.y=level*103*Math.sin(angle);
          intervals.set(n,[cursor,cursor+w,level+1]);cursor+=w;
        }
      }
      spread(roots,-Math.PI/2,Math.PI*1.5,roots.length>1?1:0);
      for (const n of work.reverse()) spread(children.get(n),...intervals.get(n));
      const N=ns.length, fx=new Float64Array(N),fy=new Float64Array(N);
      const index=new Map(ns.map((n,i)=>[n,i]));
      const pairs=links.map(({a,b})=>[index.get(a),index.get(b)]);
      const steps=N<300?225:N<800?90:N<2000?25:0;
      for(let t=0;t<steps;t++) {
        fx.fill(0);fy.fill(0);
        const relax=t>=steps-32;
        for(let i=0;i<N;i++) for(let j=0;j<i;j++) {
          const a=ns[i],b=ns[j],dx=a.x-b.x||.001,dy=a.y-b.y||.001;
          const d2=dx*dx+dy*dy;
          if(relax && d2>=6400) continue;
          const d=Math.sqrt(d2),push=relax ? Math.min(3,(80-d)*.4/d) : Math.min(3,37000/(d2*d));
          fx[i]+=dx*push;fy[i]+=dy*push;fx[j]-=dx*push;fy[j]-=dy*push;
        }
        if(!relax) for(const [i,j] of pairs) {
          const a=ns[i],b=ns[j],dx=a.x-b.x,dy=a.y-b.y;
          const pull=.16*(1-81/Math.max(1,Math.sqrt(dx*dx+dy*dy)));
          fx[i]-=dx*pull;fy[i]-=dy*pull;fx[j]+=dx*pull;fy[j]+=dy*pull;
        }
        for(let i=0;i<N;i++) {
          const n=ns[i],vx=fx[i]-(relax?0:.003*n.x),vy=fy[i]-(relax?0:.009*n.y);
          const step=relax ? .8 : Math.min(.86,(steps-32-t)/34,20/Math.max(1,Math.sqrt(vx*vx+vy*vy)));
          n.x+=vx*step;n.y+=vy*step;
        }
      }
      layout.cache={signature,coords:ns.map(n=>[n.x,n.y])};
    }
    // Keep an edge clear of profiles that sit in front of its chord. Choose
    // the least bow which clears the intervening circular hit areas.
    path=(a,b)=>{
      const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      if (length<102 || ns.length>1000)return straight(a,b);
      const near=[];
      for(const c of ns) if(c!==a && c!==b){
        const x=((c.x-a.x)*dx+(c.y-a.y)*dy)/length;
        const y=((c.y-a.y)*dx-(c.x-a.x)*dy)/length;
        if(x>-35 && x<length+35 && Math.abs(y)<200) near.push([x,y]);
      }
      if (!near.some(([,y])=>Math.abs(y)<34)) return straight(a,b);
      let best=0,max=0;
      for(let h=10;h<=150;h+=10) {
        for(const bow of [-h,h]){
          let clearance=Infinity;
          for(const [x,y] of near) {
            const t=Math.max(0,Math.min(1,x/length));
            const test=Math.abs(4*bow*t*(1-t)-y);
            if(test>120)continue;
            let px=0,py=0;
            for(let k=1;k<=20;k++){
              const u=k/20,qx=length*u,qy=4*bow*u*(1-u),vx=qx-px,vy=qy-py;
              const p=Math.max(0,Math.min(1,((x-px)*vx+(y-py)*vy)/(vx*vx+vy*vy)));
              const rx=x-px-p*vx,ry=y-py-p*vy;
              clearance=Math.min(clearance,rx*rx+ry*ry);
              px=qx;py=qy;
            }
            if(clearance<=max)break;
          }
          if(clearance>max){best=bow;max=clearance}
          if(max>=1156)break;
        }
        if(max>=1156)break;
      }
      return 'M'+point(a.x,a.y)+'Q'+point((a.x+b.x)/2-2*best*dy/length,(a.y+b.y)/2+2*best*dx/length)+' '+point(b.x,b.y);
    };
    for(const n of ns) mark(n.x,n.y,86,54);
  } else {
    // Co-parents and sibling leads occupy contiguous blocks. Order blocks by
    // the nearest direct line, then align neighbouring generations subject to
    // non-overlap constraints using weighted isotonic regression.
    const block=new Map(ns.map(n=>[n,{members:[n],up:[],down:[],level:n.depth}]));
    const mates=lookup();
    function group(a,b) {
      const A=block.get(a),B=block.get(b);
      if(A===B || A.level!==B.level) return;
      for(const m of B.members) {block.set(m,A);A.members.push(m)}
    }
    for(const n of ns) {
      const p=above.get(n); if(!p.length)continue;
      for(const m of p.slice(1)) {group(p[0],m);mates.get(p[0]).push(m);mates.get(m).push(p[0]);}
    }
    for(const {a,b,e} of links) if(e.type==='sibling') group(a,b);
    const blocks=[...new Set(block.values())];
    const offset=new Map(), rows=new Map();
    const X=214,Y=164;
    for(const c of blocks) {
      // Keep the central co-parent pair together. Place collateral relatives
      // to either side, without folding a sibling into the parental unit.
      const primary=c.members.find(n=>mates.get(n).length)||c.members[0];
      const next=mates.get(primary)[0];
      const left=[],right=[];
      for(const n of c.members) {
        if(n===primary || n===next)continue;
        if(next && adjacent.get(primary).some(([p,g])=>p===n && !g)) left.push(n);
        else right.push(n);
      }
      c.members=[...left.reverse(),primary,...(next?[next]:[]),...right];
      c.width=c.members.length;
      c.members.forEach((n,i)=>offset.set(n,i-(c.width-1)/2));
      if(!rows.has(c.level)) rows.set(c.level,[]);
      rows.get(c.level).push(c);
    }
    for(const {a,b,e} of links) {
      const A=block.get(a),B=block.get(b);
      if(A===B) continue;
      if(e.type==='parent') {
        A.up.push([B,a,b]);B.down.push([A,b,a]);
      } else if(e.type==='granddaughter'||e.type==='grandchild') {
        B.up.push([A,b,a,true]);A.down.push([B,a,b]);
      }
    }
    // Preserve input order for siblings without implying any birth order.
    const queue=[],linear=new Set();
    for(const root of roots) {
      const c=block.get(root);c.x=queue.length*(ns.length+3);
      queue.push(c);linear.add(c);
    }
    for(const c of queue) {
      // Grandparent links are left out: they would pull a couple away from its own child.
      const parents=[...new Set(c.up.filter(x=>!x[3]).map(x=>x[0]))].sort((A,B)=>{
        const at=C=>mean(c.up.filter(x=>x[0]===C).map(x=>offset.get(x[1])));
        return at(A)-at(B);
      });
      parents.forEach((p,i)=>{
        if(linear.has(p))return;
        p.x=c.x+(i-(parents.length-1)/2)*Math.pow(.47,Math.max(0,c.level));
        linear.add(p);queue.push(p);
      });
    }
    const pending=[...queue];
    for(const c of pending) {
      for(const [p] of [...c.down,...c.up]) {
        if(p.x!=null)continue;
        p.x=c.x;pending.push(p);
      }
    }
    const rowOrder=[...rows.keys()].sort((a,b)=>a-b);
    for(const row of rows.values()) {
      row.sort((a,b)=>(a.x||0)-(b.x||0));
      let x=-row.reduce((s,c)=>s+c.width,0)/2;
      for(const c of row) {c.x=x+c.width/2;x+=c.width;}
    }
    function align(row) {
      let step=0;
      const runs=[];
      for (const c of row) {
        const target=([p,a,b])=>p.x+offset.get(b)-offset.get(a);
        const centres=[];
        if(c.up.length)centres.push(mean(c.up.map(target)));
        if(c.down.length)centres.push(mean(c.down.map(target)));
        const x=centres.length?mean(centres):c.x;
        const weight=linear.has(c)?2:1;
        c.slot=step+c.width/2;step+=c.width+.12;
        runs.push({blocks:[c],w:weight,x:x-c.slot});
        while(runs.length>1 && runs.at(-1).x<runs.at(-2).x) {
          const b=runs.pop(),a=runs.at(-1);
          a.x=(a.x*a.w+b.x*b.w)/(a.w+b.w);a.w+=b.w;a.blocks.push(...b.blocks);
        }
      }
      for(const run of runs) for(const c of run.blocks)c.x=run.x+c.slot;
    }
    for(let round=0;round<26;round++) {
      for(const level of rowOrder) align(rows.get(level));
      rowOrder.reverse();
    }
    for(const c of blocks) for(const n of c.members) {
      n.x=number((c.x+offset.get(n))*X);n.y=-Y*c.level;
    }
    // On a small screen the anchor, its parent and the first couple should
    // be visible together. Move whole rows so cards never collide.
    let anchor=by.get(first);
    for(let step=0;step<2;step++){
      const parents=above.get(anchor);
      if(!parents.length || !parents.every(p=>p.depth===anchor.depth+1))break;
      const shift=anchor.x-mean(parents.map(p=>p.x));
      for(const p of ns) if(p.depth===anchor.depth+1)p.x=number(p.x+shift);
      if(parents.length>1)break;
      anchor=parents[0];
    }
    // Each distinct set of parents has its own horizontal lane. Reusing one
    // line across overlapping families would falsely suggest shared ancestry.
    const buses=new Map(), busFor=new Map();
    for(const {a,b,e} of links) if(e.type==='parent' && a.depth+1===b.depth) {
      const key=JSON.stringify([a.depth,above.get(a).map(p=>p.id).sort()]);
      if(!buses.has(key))buses.set(key,{level:a.depth,min:Infinity,max:-Infinity});
      const bus=buses.get(key);bus.min=Math.min(bus.min,a.x,b.x);bus.max=Math.max(bus.max,a.x,b.x);
      busFor.set(a,bus);
    }
    for(const level of rowOrder){
      const lanes=[],row=[...buses.values()].filter(b=>b.level===level).sort((a,b)=>a.min-b.min);
      for(const b of row){
        let j=lanes.findIndex(end=>end+22<b.min);
        if(j===-1)j=lanes.length;
        b.lane=j;lanes[j]=b.max;
      }
      for(const b of row)b.dy=(b.lane-(lanes.length-1)/2)*Math.min(14,42/lanes.length);
    }
    path=(a,b,e)=>{
      const x=a.x,y=a.y,u=b.x,v=b.y;
      if(e.type==='parent' && y-v===Y){
        const mid=(y+v)/2+busFor.get(a).dy;
        return line([[x,y-38],[x,mid],[u,mid],[u,v+38]]);
      }
      if(y===v) {
        const sign=Math.sign(u-x);
        if(Math.abs(x-u)<=X+1)return line([[x+98*sign,y],[u-98*sign,v]]);
        const lift=y-56;
        return line([[x+98*sign,y],[x+sign*107,y],[x+sign*107,lift],[u,lift],[u,v-38]]);
      }
      // Grandparent indications skip a generation. Route through an actual
      // gap in the intermediate row, without creating an invented parent.
      if(Math.abs(y-v)===2*Y) {
        const dy=Math.sign(v-y),middle=(y+v)/2;
        const row=ns.filter(n=>n.y===middle);
        let through=(x+u)/2;
        const hit=row.find(n=>Math.abs(n.x-through)<104);
        if(hit)through=hit.x+(through<hit.x?-107:107);
        return line([[x,y+dy*38],[x,y+dy*50],[through,y+dy*50],[through,v-dy*50],[u,v-dy*50],[u,v-dy*38]]);
      }
      return straight(a,b);
    };
  }
  if (mode==='tree'||mode==='pedigree') for(const n of nodes)mark(n.x,n.y,98,38);
  if (!bounds.length) for(const n of nodes)mark(n.x,n.y,98,38);
  let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [a,b,c,d] of bounds){x=Math.min(x,a);y=Math.min(y,b);right=Math.max(right,c);bottom=Math.max(bottom,d);}
  return {nodes,edges:visible.map(({a,b,e})=>({...e,d:path(a,b,e)})),bounds:{x,y,width:right-x,height:bottom-y}};
}
