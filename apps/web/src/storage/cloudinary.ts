import 'server-only';
import {createHash} from 'node:crypto';
import {v2 as cloudinary} from 'cloudinary';
import {cloudinaryConfig} from './config';
import {MAX_ASSET_BYTES} from './contracts';
import {ProjectError} from '../projects/contracts';
export type ObjectStore={put(key:string,body:Uint8Array,type:string,hash:string):Promise<void>;verify(key:string,bytes:number,hash:string,type:string):Promise<void>};
export type ReadableObjectStore=ObjectStore&{read(key:string,bytes:number,hash:string,type:string):Promise<Uint8Array>};
type Metadata={bytes:number;context?:{custom?:Record<string,string>}};
export type CloudTransport={upload(key:string,body:Uint8Array,type:string,hash:string):Promise<void>;metadata(key:string):Promise<Metadata>;download(key:string):Promise<Response>};
function transport():CloudTransport {
 cloudinary.config({...cloudinaryConfig(),secure:true});
 return {
  async upload(key,body,type,hash){await new Promise<void>((resolve,reject)=>{
   const stream=cloudinary.uploader.upload_stream({public_id:key,resource_type:'raw',type:'authenticated',overwrite:false,context:{sha256:hash,content_type:type},timeout:60000},(error,result)=>error||!result?reject(Error('upload')):resolve());
   stream.on('error',reject);stream.end(Buffer.from(body));
  });},
  async metadata(key){return cloudinary.api.resource(key,{resource_type:'raw',type:'authenticated',context:true});},
  async download(key){return fetch(cloudinary.url(key,{resource_type:'raw',type:'authenticated',sign_url:true,secure:true}),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});}
 };
}
export function cloudinaryStore(client?:CloudTransport):ReadableObjectStore {
 const provider=client??transport();
 async function read(key:string,bytes:number,hash:string,type:string){
  try{
   if(!Number.isInteger(bytes)||bytes<1||bytes>MAX_ASSET_BYTES)throw Error();
   const info=await provider.metadata(key);
   if(info.bytes!==bytes||info.context?.custom?.sha256!==hash||info.context?.custom?.content_type!==type)throw Error();
   const response=await provider.download(key);if(!response.ok||!response.body)throw Error();
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let length=0;const digest=createHash('sha256');
   try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>bytes)throw Error();chunks.push(value);digest.update(value);}}finally{await reader.cancel().catch(()=>{});}
   if(length!==bytes||digest.digest('hex')!==hash)throw Error();return Buffer.concat(chunks);
  }catch{throw new ProjectError(503,'ASSET_INTEGRITY_FAILED','Stored media could not be verified or recovered.');}
 }
 return {
  async put(key,body,type,hash){
   if(!body.byteLength||body.byteLength>MAX_ASSET_BYTES||createHash('sha256').update(body).digest('hex')!==hash)throw new ProjectError(422,'INVALID_ASSET','Invalid media bytes.');
   try{await provider.upload(key,body,type,hash);}catch{
    // An ambiguous upload can only be accepted after verifying the exact existing bytes.
    try{await read(key,body.byteLength,hash,type);}catch{throw new ProjectError(503,'STORAGE_UNAVAILABLE','Upload could not be confirmed. Recover the same asset.');}
   }
  },read,async verify(key,bytes,hash,type){await read(key,bytes,hash,type);}
 };
}
