import {v2 as cloudinary, type UploadApiResponse} from 'cloudinary';

export function mediaClient() {
  const {CLOUDINARY_CLOUD_NAME:cloud_name,CLOUDINARY_API_KEY:api_key,CLOUDINARY_API_SECRET:api_secret}=process.env;
  if(!cloud_name||!api_key||!api_secret) throw new Error('Cloudinary is not configured');
  cloudinary.config({cloud_name,api_key,api_secret,secure:true});
  return cloudinary;
}

export const MAX_ASSET_BYTES=20*1024*1024;
export const mediaTypes:Record<string,{resource_type:'image'|'video';formats:string[]}>= {
  'image/png':{resource_type:'image',formats:['png']},
  'image/jpeg':{resource_type:'image',formats:['jpg']},
  'image/webp':{resource_type:'image',formats:['webp']},
  'video/mp4':{resource_type:'video',formats:['mp4']},
  'audio/mpeg':{resource_type:'video',formats:['mp3']},
  'audio/wav':{resource_type:'video',formats:['wav']}
};

export async function uploadPrivate(bytes:Buffer,publicId:string,mimeType:string) {
  const media=mediaTypes[mimeType];
  if(!media||!bytes.length||bytes.length>MAX_ASSET_BYTES) throw new Error('Unsupported media');
  const client=mediaClient();
  return new Promise<UploadApiResponse>((resolve,reject)=>{
    const stream=client.uploader.upload_stream({public_id:publicId,resource_type:media.resource_type,
      type:'authenticated',overwrite:false,allowed_formats:media.formats,timeout:60000},(error,result)=>{
      if(error||!result) reject(new Error('Private upload failed'));
      else resolve(result);
    });
    stream.on('error',()=>reject(new Error('Private upload failed')));
    stream.end(bytes);
  });
}

// Ten minutes tolerates modest server clock skew. Links stay server-side;
// every client read still checks the current session and project ownership.
export function privateDownload(publicId:string,format:string,resourceType:'image'|'video',expiresAt=Math.floor(Date.now()/1000)+600) {
  return mediaClient().utils.private_download_url(publicId,format,{resource_type:resourceType,type:'authenticated',expires_at:expiresAt,attachment:false});
}
