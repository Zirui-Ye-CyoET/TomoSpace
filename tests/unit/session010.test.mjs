import test from 'node:test';
import assert from 'node:assert/strict';
import {Runtime} from '../live.mjs';

test('old queued saves never apply to a replacement session',async()=>{
 const s=new Runtime.ProjectState();
 s.activate('A','A');
 const job=s.enqueue(false,()=>assert.fail('stale write'));
 s.activate('B','B');
 await assert.rejects(job,/changed/);
 assert.equal(s.phase,'idle');
 assert.equal(s.expected('home','A.tsp'),'new');
});

test('coalesce autosaves, expose failures, retry without losing concurrent edits',async()=>{
 const s=new Runtime.ProjectState(), seen=[];
 s.observe((event,state)=>seen.push(state.phase));
 const bad=s.enqueue(true,async()=>{throw Error('offline')});
 assert.equal(s.enqueue(true,()=>{}),bad);
 await assert.rejects(bad,/offline/);
 assert.equal(s.error,'offline');
 await s.enqueue(false,async()=>{
  const rev=s.revision;
  s.touch();
  s.saved('id','Study',rev,{directory:'one',file:'Study.tsp',token:'ok'});
 });
 assert.equal(s.dirty,true);
 assert.equal(s.expected('two','Study.tsp'),'new');
 assert.equal(s.expected('one','Study.tsp'),'ok');
 assert.equal(s.error,'');
 assert(seen.includes('error'));
 assert(Object.isFrozen(s.status()));
});
