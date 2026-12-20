import {normalize,diff,search} from './graph.mjs';
const by=id=>document.getElementById(id);
const beforeName='click-before.json',afterName='click-after.json';
let current=null,baseline=null,active=null,sequence=0;
function node(tag,txt,cl){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cl)e.className=cl;return e;}
function svg(tag,props){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(props))e.setAttribute(k,v);return e;}
function status(message){by('status').textContent=message;}
function locate(id){active=id;renderResults();renderSelection();}
function renderResults(){
  if(!current)return;
  const result=search(current,by('search').value);
  by('results').replaceChildren(...result.map(n=>{
    const button=node('button',n.label);
    button.type='button';if(n.id===active)button.setAttribute('aria-current','true');
    if(n.path)button.append(node('small',n.path));button.onclick=()=>locate(n.id);return button;
  }),...(result.length?[]:[node('p','No matching nodes.')]));
}
function labelAt(map,text,x,y){
  const txt=svg('text',{x,y,'text-anchor':'middle'});
  txt.textContent=text.length>24?text.slice(0,22)+'…':text;
  map.append(txt);
}
function renderSelection(){
  const map=by('map'), related=by('related'), symbols=by('symbols');
  map.replaceChildren();related.replaceChildren();symbols.replaceChildren();
  const selected=current?.nodes.get(active);
  if(!selected){by('selection').textContent='Choose a result to inspect its connections.';return;}
  const links=current.adj.get(active);
  by('selection').textContent=[selected.label,selected.path,`${links.length} relationship(s)`].filter(Boolean).join(' · ');
  const top=links.slice(0,8);
  top.forEach((entry,i)=>{
    const x=i%2?454:166,y=46+Math.floor(i/2)*70, target=current.nodes.get(entry.other);
    map.append(svg('line',{x1:310,y1:156,x2:x,y2:y,stroke:'#619982','stroke-width':2}));
    map.append(svg('rect',{x:x-76,y:y-15,width:152,height:30,rx:8,fill:'#213c42'}));
    labelAt(map,target.label,x,y+4);
  });
  map.append(svg('rect',{x:224,y:137,width:172,height:38,rx:8,fill:'#2c594c',stroke:'#a4edca'}));
  labelAt(map,selected.label,310,161);
  for(const rel of links.slice(0,35)){
    const n=current.nodes.get(rel.other);
    const b=node('button',n.label);
    b.append(node('small',`${rel.direction} · ${rel.edge.relation}${rel.edge.lines.length?' · import lines '+rel.edge.lines.join(', '):''}`));
    b.onclick=()=>locate(n.id);related.append(b);
  }
  if(links.length>35)related.append(node('p','Showing the first 35 connections.'));
  if(selected.symbols.length){
    symbols.append(node('h3','Top-level symbols'));
    const list=node('ul');
    for(const symbol of selected.symbols.slice(0,30))
      list.append(node('li',symbol.name+(symbol.line?` · line ${symbol.line}`:'')));
    symbols.append(list);
  }
}
function renderCompare(){
  by('changes').replaceChildren();by('docs').replaceChildren();
  if(!current||!baseline){by('delta').textContent='Open a baseline, or load the Click example to compare two real commits.';return;}
  const d=diff(baseline,current);
  by('delta').textContent=`${d.filter(x=>x.status==='Added').length} added · ${d.filter(x=>x.status==='Changed').length} changed · ${d.filter(x=>x.status==='Removed').length} removed`;
  for(const n of d.slice(0,100))by('changes').append(node('div',`${n.status} · ${n.label}${n.path?' · '+n.path:''}`,'deltaRow'));
  if(d.length>100)by('changes').append(node('p','Showing the first 100 changed records.'));
  if(baseline.docs.length||current.docs.length){
    const a=new Map(baseline.docs.map(v=>[v.path,v.blob])),b=new Map(current.docs.map(v=>[v.path,v.blob]));
    const updates=[...current.docs.filter(v=>a.get(v.path)!==v.blob).map(v=>`${a.has(v.path)?'Changed':'Added'} · ${v.path}`),
      ...baseline.docs.filter(v=>!b.has(v.path)).map(v=>'Removed · '+v.path)];
    by('docs').append(node('h3',`Documentation changes (${updates.length})`));
    for(const message of updates.slice(0,30))by('docs').append(node('div',message,'deltaRow'));
    if(updates.length>30)by('docs').append(node('p','Showing the first 30 changed paths.'));
  }
}
function show(){
  by('nodes').textContent=current?.nodes.size??'—';
  by('edges').textContent=current?.edges.length??'—';
  by('version').textContent=current?.version.slice(0,12)||'Not recorded';
  by('reuse').textContent=current?.reused??'—';
  renderResults();renderSelection();renderCompare();
}
async function snapshot(path){
  const response=await fetch(path);
  if(!response.ok)throw Error(`Snapshot unavailable (${response.status}).`);
  return normalize(await response.json());
}
by('example').onclick=async()=>{
  const turn=++sequence;
  status('Loading two public Click snapshots…');
  try{
    const pair=await Promise.all([snapshot(afterName),snapshot(beforeName)]);
    if(turn!==sequence)return;
    [current,baseline]=pair;active=current.nodes.has('click.core')?'click.core':current.nodes.keys().next().value;
    by('search').value='';status('Public Click snapshots loaded. Read the graph below or compare the two commits.');show();
  }catch(e){if(turn===sequence)status(e.message);}
};
async function file(which,f){
  if(!f)return;
  const turn=++sequence;
  status('Reading the selected graph in this browser…');
  try{
    if(f.size>35_000_000)throw Error('File exceeds 35 MB. Export a scoped graph.');
    const graph=normalize(JSON.parse(await f.text()));
    if(turn!==sequence)return;
    if(which==='baseline')baseline=graph;
    else {current=graph;active=graph.nodes.keys().next().value;by('search').value='';}
    status(`Local ${which} loaded: ${graph.nodes.size} nodes · ${graph.edges.length} edges`+(graph.dropped?` · ${graph.dropped} dangling edge(s) skipped`:'')+(graph.warnings?` · ${graph.warnings} file(s) could not be parsed`:'')+'.');
    show();
  }catch(e){if(turn===sequence)status(`Could not open graph: ${e.message}`);}
}
by('current').onchange=e=>file('graph',e.target.files[0]);
by('baseline').onchange=e=>file('baseline',e.target.files[0]);
by('search').oninput=renderResults;
