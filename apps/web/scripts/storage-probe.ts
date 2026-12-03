import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {v2 as cloudinary} from 'cloudinary';
import {cloudinaryStore} from '../src/storage/cloudinary';
const key=`namaste-migration-qa/${randomUUID()}.json`,body=Buffer.from(JSON.stringify({check:'private storage',nonce:randomUUID()}));
const hash=createHash('sha256').update(body).digest('hex');
const store=cloudinaryStore();
try{
 await store.put(key,body,'application/json',hash);
 await store.verify(key,body.length,hash,'application/json');
 assert.deepEqual(await store.read(key,body.length,hash,'application/json'),body);
 await store.put(key,body,'application/json',hash);
 await assert.rejects(store.read(key,body.length,'0'.repeat(64),'application/json'));
 const unsigned=await fetch(cloudinary.url(key,{resource_type:'raw',type:'authenticated',secure:true}),{signal:AbortSignal.timeout(15000)});
 assert.ok([401,403,404].includes(unsigned.status));await unsigned.body?.cancel();
 console.log('Live Cloudinary passed: authenticated raw upload, exact-byte recovery, replay, wrong-hash rejection and unsigned-access denial.');
}finally{await cloudinary.uploader.destroy(key,{resource_type:'raw',type:'authenticated',invalidate:true});}
