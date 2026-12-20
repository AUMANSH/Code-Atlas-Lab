import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,diff,search} from './graph.mjs';
const a={id:'work',label:'work',source_file:'src/work.py',symbols:[{name:'build_cli',line:17}],blob:'old'};
const b={id:'helper',label:'helper'};
const graph=(nodes,links=[],directed=true)=>normalize({nodes,links,directed});
test('reads Graphify links and treats undirected edges as links',()=>{
 const x=graph([a,b],[{source:'work',target:'helper',relation:'imports'}],false);
 assert.equal(x.adj.get('helper')[0].direction,'Linked');
});
test('shows dependencies and dependents for directed graphs',()=>{
 const x=graph([a,b],[{source:'work',target:'helper'}]);
 assert.equal(x.adj.get('work')[0].direction,'Uses');
 assert.equal(x.adj.get('helper')[0].direction,'Used by');
});
test('reports dangling edges and rejects duplicate nodes',()=>{
 assert.equal(graph([a],[{source:'work',target:'missing'}]).dropped,1);
 assert.throws(()=>graph([a,a]),/unique/);
});
test('diff separates additions, removals and real changes',()=>{
 const before=graph([a,b]);const after=graph([{...a,blob:'new'},{id:'cli'}]);
 assert.deepEqual(diff(before,after).map(x=>x.status),['Changed','Added','Removed']);
});
test('search indexes public symbols',()=>assert.equal(search(graph([b,a]),'build_cli')[0].id,'work'));
