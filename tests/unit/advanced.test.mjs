import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const A=new Function(fs.readFileSync('outputs/modules/07-analysis.js','utf8')+';return ModelAnalysis')();
test('score-ordered suppression is stable and uses physical distances',()=>{
 const pts=[[1,0,0],[2,0,0],[4,0,0],[1,0,1]];
 assert.deepEqual([...A.conflicts(pts,[1,1,3],1.1,[.3,.6,.4,.7])],[0]);
 assert.deepEqual([...A.conflicts(pts,[1,1,3],1.1,null)],[1]);
 assert.deepEqual(A.groups(pts,[1,1,3],1.1),[[0,1],[2],[3]]);
});
test('anisotropic trace detects a right angle and measures length',()=>{
 assert.deepEqual(A.traceStats([[0,0,0],[0,0,2],[1,0,2]],[1,1,3]),{angle:90,index:1,length:7,gap:6});
});
test('membrane sections and uncapped surface area',()=>{
 const rows=[0,2].map(z=>[[0,0,z],[2,0,z]]);
 assert.deepEqual([...A.sections(rows)][1],[[0,0,1],[2,0,1]]);
 assert.equal(A.surfaceArea(rows,[[0,1,2],[1,3,2]],[1,1,3]),12);
 assert.throws(()=>[...A.sections(rows.reverse())],/Match/);
});
test('six-neighbor cleanup compares connected regions across planes, preserving source',()=>{
 const x=Uint8Array.of(0,0,1,1,0,0,0,0,1,0,0,0);
 assert.deepEqual([...A.islands(x,[3,2,2],2,false)],[0,0,1,0,0,0,0,0,1,0,0,0]);
 assert.deepEqual(A.islands(x,[3,2,2],1,true),A.islands(x,[3,2,2],2,false));
 assert.equal(x[3],1);
});
import {Runtime} from '../live.mjs';
test('delete undo is bounded, scoped to the workspace and cleared on reload',()=>{
 const p=new Runtime.ProjectState();
 for(let n=0;n<24;n++)p.rememberDeletion('one','start',n);
 assert.equal(p.deletionHistory('one').start.length,20);
 assert.equal(p.deletionHistory('one').start[0],4);
 assert.equal(p.deletionHistory('one').library.length,0);
 assert.equal(p.deletionHistory('two').start.length,0);
 p.rememberDeletion('two','library',1);
 p.id='another';
 assert.equal(p.deletionHistory('two').library.length,0);
 p.rememberDeletion('two','library',2);
 p.resetDeletionHistory();
 assert.equal(p.deletionHistory('two').library.length,0);
});
