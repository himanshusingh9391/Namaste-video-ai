import {ObjectId} from 'mongodb';
import {databaseClient} from '../../../lib/auth';
import {fail,projects,withOwner} from '../../../lib/projects';
import {privateDownload} from '../../../lib/cloudinary';

export function GET(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)) return fail(404,'Media unavailable');
    const asset=await databaseClient().db().collection('assets').findOne({_id:new ObjectId(id),ownerId,status:'ready'});
    if(!asset||!await projects().findOne({_id:asset.projectId,ownerId,deletedAt:{$exists:false}})) return fail(404,'Media unavailable');
    const range=request.headers.get('range');
    if(range&&!/^bytes=\d*-\d*$/.test(range)) return fail(416,'Unsupported byte range');
    const response=await fetch(privateDownload(asset.publicId,asset.format,asset.resourceType),{
      cache:'no-store',signal:AbortSignal.timeout(60000),headers:range?{Range:range}:{},redirect:'error'
    });
    if(response.status===404) return fail(404,'Media unavailable');
    if(response.status===416) return fail(416,'Unsupported byte range');
    if(!response.ok) return fail(502,'Media temporarily unavailable');
    const headers=new Headers({'Cache-Control':'private, no-store','Content-Type':asset.mimeType,'X-Content-Type-Options':'nosniff','Content-Disposition':'inline'});
    for(const name of ['content-length','content-range','accept-ranges']) {
      const value=response.headers.get(name);if(value)headers.set(name,value);
    }
    return new Response(response.body,{status:response.status,headers});
  });
}
