import {dependencies} from '../../../src/auth/runtime';
import {storageService} from '../../../src/storage/service';
import {cloudinaryStore} from '../../../src/storage/cloudinary';
import {byteRange} from '../../../src/storage/gateway';
import {ProjectError} from '../../../src/projects/contracts';
export const runtime='nodejs';
async function serve(request:Request,context:{params:Promise<{token:string}>}){
 const headers=new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
 try{
  const {token}=await context.params;
  if(!/^[A-Za-z0-9_-]{43}$/.test(token)||new URL(request.url).search)return new Response(null,{status:404,headers});
  const {db,client,config}=await dependencies();
  const origin=request.headers.get('origin');if(origin&&origin!==config.origin)return new Response(null,{status:403,headers});
  const asset=await storageService(db,client).authorize({token,method:request.method as 'GET'|'HEAD'});
  let range;
  try{range=byteRange(request.headers.has('if-range')&&request.headers.get('if-range')!==`"${asset.sha256}"`?null:request.headers.get('range'),asset.bytes);}catch{headers.set('Content-Range',`bytes */${asset.bytes}`);return new Response(null,{status:416,headers});}
  // Private signed provider URLs never leave the server. Verify the original bytes before delivery.
  const body=await cloudinaryStore().read(asset.objectKey,asset.bytes,asset.sha256,asset.contentType);
  headers.set('Content-Type',asset.contentType);headers.set('Content-Disposition',asset.disposition);headers.set('Accept-Ranges','bytes');headers.set('ETag',`"${asset.sha256}"`);headers.set('Content-Length',String(range?.length??asset.bytes));
  if(range)headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${asset.bytes}`);
  return new Response(request.method==='HEAD'?null:Buffer.from(range?body.subarray(range.offset,range.offset+range.length):body),{status:range?206:200,headers});
 }catch(error){return new Response(null,{status:error instanceof ProjectError&&error.status===404?404:503,headers});}
}
export const GET=serve;
export const HEAD=serve;
