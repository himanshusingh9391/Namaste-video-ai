import { fail, withOwner } from '../../lib/projects';

export function GET(request:Request) {
  return withOwner(request,async()=>{
    if(!process.env.ELEVENLABS_API_KEY) return fail(503,'Voice previews are unavailable');
    const configured=[
      {id:'daniel',providerId:'onwK4e9ZLuTAKqWW03F9'},
      {id:'monika',providerId:process.env.ELEVENLABS_INDIAN_ENGLISH_FEMALE_VOICE_ID},
      {id:'viraj',providerId:process.env.ELEVENLABS_INDIAN_ENGLISH_MALE_VOICE_ID}
    ];
    const results=await Promise.allSettled(configured.filter(voice=>voice.providerId).map(async voice=>{
      const response=await fetch('https://api.elevenlabs.io/v1/voices/'+encodeURIComponent(voice.providerId!),{
        headers:{'xi-api-key':process.env.ELEVENLABS_API_KEY!},signal:AbortSignal.timeout(10000)
      });
      if(!response.ok) throw Error();
      const data=await response.json();
      const preview=new URL(data.preview_url);
      if(preview.protocol!=='https:') throw Error();
      return {id:voice.id,name:typeof data.name==='string'?data.name:voice.id,previewUrl:preview.href};
    }));
    const voices=results.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
    if(!voices.length) return fail(503,'Voice previews are unavailable. Try again.');
    return Response.json({voices},{headers:{'Cache-Control':'private, no-store'}});
  });
}
