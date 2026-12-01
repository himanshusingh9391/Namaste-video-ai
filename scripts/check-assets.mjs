import assert from 'node:assert/strict';
import {ObjectId} from 'mongodb';
import {randomUUID} from 'node:crypto';
import {v2 as cloudinary} from 'cloudinary';

export async function checkAssets(base,cookie,db) {
  const headers={cookie,origin:base,'Content-Type':'application/json','Idempotency-Key':randomUUID()};
  const created=await fetch(base+'/api/projects',{method:'POST',headers,body:JSON.stringify({title:'Private media regression'})});
  assert.equal(created.status,201);
  const {id}=await created.json();
  const route=`/api/projects/${id}/assets`;
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7V8AAAAASUVORK5CYII=','base64');
  const upload=(mime='image/png',body=png)=>fetch(base+route,{method:'POST',headers:{cookie,origin:base,'Content-Type':mime},body});
  assert.equal((await upload('text/html')).status,415);
  assert.equal((await fetch(base+route,{method:'POST',headers:{'Content-Type':'image/png'},body:png})).status,401);
  assert.equal((await fetch(base+'/api/assets/'+new ObjectId(),{headers:{cookie}})).status,404);
  const project=await db.collection('projects').findOne({_id:new ObjectId(id)});
  await db.collection('projects').updateOne({_id:project._id},{$set:{ownerId:'foreign-owner'}});
  assert.equal((await upload()).status,404);
  await db.collection('projects').updateOne({_id:project._id},{$set:{ownerId:project.ownerId}});
  if(!process.env.CLOUDINARY_API_SECRET) {
    assert.equal((await upload()).status,503);
    console.log('Verified asset authentication, missing configuration, unsupported media and project ownership. Live Cloudinary checks skipped: no secret.');
    return;
  }
  cloudinary.config({cloud_name:process.env.CLOUDINARY_CLOUD_NAME,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET,secure:true});
  let asset;
  try {
    const response=await upload();assert.equal(response.status,201);
    const result=await response.json();
    asset=await db.collection('assets').findOne({_id:new ObjectId(result.id)});
    assert.equal(asset.status,'ready');
    const get=()=>fetch(base+result.mediaPath,{headers:{cookie}});
    const media=await get();assert.equal(media.status,200);assert.match(media.headers.get('cache-control'),/no-store/);
    assert.ok((await media.arrayBuffer()).byteLength>0);
    assert.equal((await fetch(base+result.mediaPath)).status,401);
    await db.collection('assets').updateOne({_id:asset._id},{$set:{ownerId:'foreign-owner'}});
    assert.equal((await get()).status,404);
    await db.collection('assets').updateOne({_id:asset._id},{$set:{ownerId:project.ownerId}});
    const unsigned=`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/authenticated/${asset.publicId}.${asset.format}`;
    assert.ok(!(await fetch(unsigned)).ok,'unsigned media must be private');
    const expired=cloudinary.utils.private_download_url(asset.publicId,asset.format,{resource_type:'image',type:'authenticated',expires_at:Math.floor(Date.now()/1000)-120});
    assert.ok(!(await fetch(expired)).ok,'expired signed download must fail');
    await db.collection('projects').updateOne({_id:project._id},{$set:{deletedAt:new Date()}});
    assert.equal((await get()).status,404);
    await db.collection('projects').updateOne({_id:project._id},{$unset:{deletedAt:''}});
    await cloudinary.uploader.destroy(asset.publicId,{resource_type:'image',type:'authenticated',invalidate:true});
    assert.equal((await get()).status,404,'missing provider asset');
    console.log('Verified live authenticated upload/read, unsigned denial, expiry, owner isolation, deleted projects and missing provider assets.');
  } finally {
    if(asset)await cloudinary.uploader.destroy(asset.publicId,{resource_type:'image',type:'authenticated',invalidate:true});
  }
}
