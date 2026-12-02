import assert from 'node:assert/strict';

export async function checkJobs(base,cookie,db) {
  const headers={'Content-Type':'application/json',origin:base,cookie};
  const key=crypto.randomUUID();
  const create=await fetch(base+'/api/projects',{method:'POST',headers:{...headers,'Idempotency-Key':key},body:JSON.stringify({title:'Durable job check',notes:'Verify queue behaviour.'})});
  assert.equal(create.status,201,'create project');
  const project=await create.json();
  const jobKey=crypto.randomUUID();
  const start=()=>fetch(base+'/api/projects/'+project.id+'/jobs',{method:'POST',headers:{...headers,'Idempotency-Key':jobKey},body:JSON.stringify({expectedVersion:project.draftVersion})});
  const first=await start();
  assert.equal(first.status,202,'accept queued job');
  const accepted=await first.json();
  const duplicate=await start();
  assert.equal(duplicate.status,202,'repeat creation key');
  assert.equal((await duplicate.json()).id,accepted.id,'duplicate delivery returns original job');
  const conflicting=await fetch(base+'/api/projects/'+project.id+'/jobs',{method:'POST',headers:{...headers,'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({expectedVersion:project.draftVersion})});
  assert.equal(conflicting.status,409,'one active job per project');
  const cancel=await fetch(base+'/api/jobs/'+accepted.id,{method:'DELETE',headers});
  assert.equal(cancel.status,200,'cancel queued job');
  assert.equal((await cancel.json()).status,'cancelled','cancel state');
  const cancelled=await fetch(base+'/api/jobs/'+accepted.id,{headers:{cookie}});
  assert.equal((await cancelled.json()).status,'cancelled','cancelled state persists');
  await db.collection('generationJobs').updateOne({_id:(await import('mongodb')).ObjectId.createFromHexString(accepted.id)},{$set:{status:'failed',active:false,error:'Injected retryable failure'}});
  const retryKey=crypto.randomUUID();
  const retry=()=>fetch(base+'/api/jobs/'+accepted.id+'/retry',{method:'POST',headers:{...headers,'Idempotency-Key':retryKey}});
  const retried=await retry();
  assert.equal(retried.status,202,'retry failed job');
  const retryJob=await retried.json();
  assert.equal(retryJob.attempt,2,'retry increments attempt');
  const retryDuplicate=await retry();
  assert.equal(retryDuplicate.status,202,'repeat retry key');
  assert.equal((await retryDuplicate.json()).id,accepted.id,'retry delivery is idempotent');
  await db.collection('generationJobs').updateOne({_id:(await import('mongodb')).ObjectId.createFromHexString(accepted.id)},{$set:{status:'failed',active:false}});
  const lateReplay=await retry();
  assert.equal(lateReplay.status,202,'retry replay after completion');
  assert.equal((await lateReplay.json()).attempt,2,'late replay must not start another billed attempt');
  console.log('Verified durable job creation replay, one-active-job guard, cancellation and retry replay.');
}
