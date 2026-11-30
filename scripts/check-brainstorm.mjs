import assert from 'node:assert/strict';

export async function checkBrainstorm(base,cookie) {
  const headers={cookie,origin:base,'Content-Type':'application/json','Idempotency-Key':'brainstorm'};
  const created=await fetch(base+'/api/projects',{method:'POST',headers,body:JSON.stringify({title:'Rain and clouds'})});
  assert.equal(created.status,201);
  const {id}=await created.json();
  const endpoint=base+'/api/projects/'+id+'/suggestions';
  const body=JSON.stringify({topic:'Rain and clouds',notes:'Explain why rain falls.'});
  assert.equal((await fetch(endpoint,{method:'POST',headers:{...headers,cookie:''},body})).status,401);
  assert.equal((await fetch(endpoint,{method:'POST',headers,body:'{}'})).status,422);
  const response=await fetch(endpoint,{method:'POST',headers,body});
  assert.equal(response.status,200,'Live Gemini suggestions');
  const {suggestions}=await response.json();
  assert.equal(suggestions.length,3);
  const voicesResponse=await fetch(base+'/api/voices',{headers});
  assert.equal(voicesResponse.status,200,'Live voice list');
  const {voices}=await voicesResponse.json();
  assert.ok(voices.length);
  const preview=await fetch(voices[0].previewUrl);
  assert.equal(preview.status,200,'Voice sample download');
  await preview.arrayBuffer();
  const draft={...suggestions[0],voiceId:voices[0].id};
  const saved=await fetch(base+'/api/projects/'+id+'/draft',{method:'PATCH',headers,body:JSON.stringify({expectedVersion:1,draft})});
  assert.equal(saved.status,200);
  const project=await (await fetch(base+'/api/projects/'+id,{headers})).json();
  assert.equal(project.draft.topic,draft.topic);
  assert.equal(project.draft.voiceId,draft.voiceId);
  console.log('Live Gemini suggestions, ElevenLabs preview and saved suggestion passed.');
}
