import {ObjectId} from 'mongodb';
import {databaseClient} from '../../../../lib/auth';
import {fail,projects,withOwner} from '../../../../lib/projects';
import {MAX_ASSET_BYTES,mediaClient,mediaTypes,uploadPrivate} from '../../../../lib/cloudinary';

export function POST(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)) return fail(404,'Project unavailable');
    const filter={_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}};
    if(!await projects().findOne(filter)) return fail(404,'Project unavailable');
    const mimeType=request.headers.get('content-type')?.split(';')[0] ?? '';
    if(!mediaTypes[mimeType]) return fail(415,'Use PNG, JPEG, WebP, MP4, MP3 or WAV media');
    if(Number(request.headers.get('content-length'))>MAX_ASSET_BYTES) return fail(413,'Maximum upload size is 20 MiB');
    mediaClient(); // Fail before reading the upload when configuration is missing.
    const reader=request.body?.getReader();
    if(!reader) return fail(422,'Provide a media file');
    const chunks:Buffer[]=[];let size=0;
    try {
      for(;;) {
        const {done,value}=await reader.read();if(done)break;
        size+=value.byteLength;
        if(size>MAX_ASSET_BYTES) {await reader.cancel();return fail(413,'Maximum upload size is 20 MiB');}
        chunks.push(Buffer.from(value));
      }
    } finally {reader.releaseLock();}
    if(!size) return fail(422,'Provide a media file');
    const assets=databaseClient().db().collection('assets');
    const assetId=new ObjectId();
    const publicId=`namaste/projects/${id}/${assetId}`;
    await assets.insertOne({_id:assetId,ownerId,projectId:filter._id,publicId,resourceType:mediaTypes[mimeType].resource_type,status:'uploading',createdAt:new Date()});
    try {
      const uploaded=await uploadPrivate(Buffer.concat(chunks),publicId,mimeType);
      if(uploaded.type!=='authenticated'||uploaded.public_id!==publicId) throw new Error('Unexpected upload response');
      await assets.updateOne({_id:assetId},{$set:{status:'ready',format:uploaded.format,bytes:uploaded.bytes,mimeType}});
      if(!await projects().findOne(filter)) return fail(404,'Project unavailable');
      return Response.json({id:assetId.toHexString(),bytes:uploaded.bytes,mediaPath:`/api/assets/${assetId}`},{status:201,headers:{'Cache-Control':'no-store'}});
    } catch {
      await assets.updateOne({_id:assetId},{$set:{status:'failed'}});
      return fail(502,'Media upload failed. Try again.');
    }
  });
}
