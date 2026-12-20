let s=(v,n=350)=>typeof v==='string'?v.slice(0,n):'';
const validId=v=>(typeof v==='string'||Number.isSafeInteger(v))?String(v):'';
export function normalize(raw){
  if(!raw||!Array.isArray(raw.nodes)||!Array.isArray(raw.links??raw.edges))throw Error('Expected a graph with nodes and links or edges.');
  const serialized=raw.links??raw.edges;
  if(!raw.nodes.length||raw.nodes.length>100000||serialized.length>350000)throw Error('Open a scoped graph: 1–100,000 nodes and at most 350,000 edges.');
  const nodes=new Map(), adj=new Map();
  for(const x of raw.nodes){
    if(!x||typeof x!=='object')throw Error('Invalid node.');
    const id=validId(x.id);
    if(!id||id.length>500||nodes.has(id))throw Error('Every node needs a unique, non-empty ID.');
    const n={id,label:s(x.label)||id,path:s(x.source_file,500),blob:s(x.blob,100),
      kind:s(x.file_type||x.kind,70),symbols:Array.isArray(x.symbols)?x.symbols.slice(0,250).map(a=>({name:s(a?.name,100),line:Number.isInteger(a?.line)?a.line:null})):[]};
    nodes.set(id,n);adj.set(id,[]);
  }
  const edges=[],directed=raw.directed===true;
  let dropped=0;
  for(const e of serialized){
    const a=validId(e?.source),b=validId(e?.target);
    if(!nodes.has(a)||!nodes.has(b)){dropped++;continue;}
    const edge={a,b,relation:s(e.relation,70)||'linked',lines:Array.isArray(e.lines)?e.lines.filter(Number.isInteger).slice(0,40):[]};
    edges.push(edge);
    adj.get(a).push({other:b,direction:directed?'Uses':'Linked',edge});
    if(a!==b)adj.get(b).push({other:a,direction:directed?'Used by':'Linked',edge});
  }
  return {nodes,edges,adj,dropped,directed,version:s(raw.built_at_commit,100),
    warnings:Array.isArray(raw.parse_warnings)?raw.parse_warnings.length:0,
    parsed:Number.isInteger(raw.scan?.parsed)?raw.scan.parsed:null,
    reused:Number.isInteger(raw.scan?.reused)?raw.scan.reused:null,
    docs:Array.isArray(raw.docs)?raw.docs.slice(0,2500).map(d=>({path:s(d?.path,500),blob:s(d?.blob,100)})).filter(d=>d.path):[]};
}

export function diff(before,after){
  const changes=[];
  const edgeKey=(here,entry)=>JSON.stringify([here,entry.other,entry.direction,entry.edge.relation]);
  const signature=n=>JSON.stringify([n.label,n.path,n.kind,n.symbols]);
  for(const [id,n] of after.nodes){
    const b=before.nodes.get(id);
    if(!b){changes.push({id,label:n.label,path:n.path,status:'Added'});continue;}
    const oldKey=before.adj.get(id).map(e=>edgeKey(id,e)).sort();
    const newKey=after.adj.get(id).map(e=>edgeKey(id,e)).sort();
    if((b.blob&&n.blob&&b.blob!==n.blob)||signature(n)!==signature(b)||JSON.stringify(oldKey)!==JSON.stringify(newKey))
      changes.push({id,label:n.label,path:n.path,status:'Changed'});
  }
  for(const [id,n] of before.nodes)if(!after.nodes.has(id))changes.push({id,label:n.label,path:n.path,status:'Removed'});
  return changes;
}

export function search(g,query,limit=40){
  const q=query.trim().toLowerCase().slice(0,120);
  if(!q)return Array.from(g.nodes.values()).slice(0,limit);
  const out=[];
  for(const n of g.nodes.values()){
    const l=n.label.toLowerCase(), p=n.path.toLowerCase();
    const score=l===q?5:l.startsWith(q)?4:l.includes(q)?3:p.includes(q)?2:n.symbols.some(x=>x.name.toLowerCase().includes(q))?1:0;
    if(score)out.push({score,n});
  }
  return out.sort((a,b)=>b.score-a.score||a.n.label.localeCompare(b.n.label)).slice(0,limit).map(x=>x.n);
}
