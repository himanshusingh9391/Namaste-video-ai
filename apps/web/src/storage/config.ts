import 'server-only';
import {ProjectError} from '../projects/contracts';
function missing(){return new ProjectError(503,'STORAGE_NOT_CONFIGURED','Private media storage needs server configuration.');}
export function privateOrigin(raw:string|undefined){
 try{const url=new URL(raw!);if(url.origin!==raw||url.username||url.password||!(url.protocol==='https:'||(process.env.NODE_ENV!=='production'&&url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))throw Error();return url.origin;}catch{throw missing();}
}
export function deliveryConfig(env:Record<string,string|undefined>=process.env){
 const origin=privateOrigin(env.MEDIA_GATEWAY_ORIGIN),secret=env.MEDIA_SERVICE_SECRET??'';
 if(secret.length<32)throw missing();return {origin,secret};
}
export function cloudinaryConfig(env:Record<string,string|undefined>=process.env){
 const {CLOUDINARY_CLOUD_NAME:cloud_name,CLOUDINARY_API_KEY:api_key,CLOUDINARY_API_SECRET:api_secret}=env;
 if(!cloud_name||!/^[a-z0-9_-]+$/i.test(cloud_name)||!api_key||!api_secret)throw missing();
 return {cloud_name,api_key,api_secret};
}
