import assert from 'node:assert/strict';
import {ObjectId} from 'mongodb';
import {randomUUID} from 'node:crypto';

export async function checkRevisions(base,cookie,db) {
  const send=(path,body,method='POST')=>fetch(base+path,{method,headers:{cookie,origin:base,'Content-Type':'application/json','Idempotency-Key':randomUUID()},body:JSON.stringify(body)});
  const created=await send('/api/projects',{title:'Revision regression'});
  assert.equal(created.status,201);
  const {id}=await created.json();
  const project=await db.collection('projects').findOne({_id:new ObjectId(id)});
  const scenes=Array.from({length:5},(_,i)=>({id:`scene-${i+1}`,narration:'Original narration',onScreenText:'Original',visualDescription:'A diagram',durationSeconds:12}));
  assert.equal((await send(`/api/projects/${id}/scenes`,{expectedVersion:1,scenes},'PATCH')).status,200);
  const changed=scenes.map((scene,i)=>i===0?{...scene,narration:'Revised narration'}:scene);
  async function proposal(version=2) {
    const _id=new ObjectId();
    await db.collection('proposals').insertOne({_id,ownerId:project.ownerId,projectId:project._id,baseVersion:version,previousScenes:scenes,scenes:changed,status:'pending'});
    return `/api/proposals/${_id}`;
  }
  const path=await proposal();
  assert.equal((await send(path,{action:'apply',expectedVersion:1})).status,409);
  assert.equal((await send(path,{action:'apply',expectedVersion:2})).status,200);
  assert.equal((await send(path,{action:'apply',expectedVersion:2})).status,404);
  const approved=await send(`/api/projects/${id}/approval`,{expectedVersion:3});
  assert.equal(approved.status,201);
  const approval=await approved.json();
  assert.equal((await send(path,{action:'restore',expectedVersion:3})).status,200);
  assert.deepEqual((await db.collection('projects').findOne({_id:project._id})).draft.scenes,scenes);
  assert.deepEqual((await db.collection('revisions').findOne({_id:new ObjectId(approval.id)})).scenes,changed);
  assert.equal((await send(`/api/projects/${id}/approval`,{expectedVersion:3})).status,409);
  const raced=await proposal(4);
  const results=await Promise.all(['apply','discard'].map(action=>send(raced,{action,expectedVersion:4})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,404]);
  const record=await db.collection('proposals').findOne({_id:new ObjectId(raced.split('/').at(-1))});
  const latest=await db.collection('projects').findOne({_id:project._id});
  assert.equal(latest.draftVersion,record.status==='applied'?5:4);
  const foreign=await proposal(latest.draftVersion);
  await db.collection('proposals').updateOne({_id:new ObjectId(foreign.split('/').at(-1))},{$set:{ownerId:'another-owner'}});
  assert.equal((await send(foreign,{action:'apply',expectedVersion:latest.draftVersion})).status,404);
  console.log('Verified revision apply/discard race, stale/replayed actions, restore, immutable approval and owner isolation.');
}
