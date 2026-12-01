import { ObjectId } from 'mongodb';
import { fail, input, projects, withOwner } from '../../../../lib/projects';
import { databaseClient } from '../../../../lib/auth';

type Scene = {id:string;narration:string;onScreenText:string;visualDescription:string;durationSeconds:number};
function validScenes(scenes:unknown): scenes is Scene[] {
  return Array.isArray(scenes) && scenes.length>=5 && scenes.length<=8 && scenes.every((scene,index)=>scene&&scene.id==='scene-'+(index+1)&&typeof scene.narration==='string'&&scene.narration.trim()&&scene.narration.length<=1200&&typeof scene.onScreenText==='string'&&scene.onScreenText.length<=220&&typeof scene.visualDescription==='string'&&scene.visualDescription.trim()&&scene.visualDescription.length<=1000&&Number.isFinite(scene.durationSeconds)&&scene.durationSeconds>=4&&scene.durationSeconds<=25) && scenes.reduce((sum,scene)=>sum+scene.durationSeconds,0)>=60 && scenes.reduce((sum,scene)=>sum+scene.durationSeconds,0)<=90;
}
export function POST(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)) return fail(404,'Project unavailable');
    const body=await input(request);
    if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1||typeof body.instruction!=='string'||!body.instruction.trim()||body.instruction.length>1000||!Array.isArray(body.sceneIds)||body.sceneIds.some((sceneId:unknown)=>typeof sceneId!=='string')) return fail(422,'Provide a valid revision request');
    const filter={_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}};
    const project=await projects().findOne(filter);
    if(!project) return fail(404,'Project unavailable');
    if(project.draftVersion!==body.expectedVersion) return fail(409,'Storyboard changed. Review the latest version.');
    if(!Array.isArray(project.draft.scenes)||!project.draft.scenes.length) return fail(422,'Create a storyboard before requesting a revision');
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(process.env.GEMINI_MODEL ?? 'gemini-3-flash-preview')+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY!},signal:AbortSignal.timeout(45000),body:JSON.stringify({
      systemInstruction:{parts:[{text:'Revise the supplied educational storyboard according to the creator instruction. Return only the full JSON scene array, retaining scene IDs and scene count. Preserve unaffected scenes unless necessary. Every scene needs narration, onScreenText, visualDescription and durationSeconds. Keep total duration 60 to 90 seconds. Do not return code.'}]},
      contents:[{parts:[{text:JSON.stringify({instruction:body.instruction,targetSceneIds:body.sceneIds,scenes:project.draft.scenes})}]}],generationConfig:{thinkingConfig:{thinkingLevel:'minimal'},maxOutputTokens:5000,responseMimeType:'application/json'}
    })});
    if(!response.ok) return fail(502,'Revision could not be generated. Try again.');
    try {
      const result=await response.json(); const scenes=JSON.parse(result.candidates?.[0]?.content?.parts?.find((part:{text?:string})=>part.text)?.text);
      if(!validScenes(scenes)||scenes.length!==project.draft.scenes.length||body.sceneIds.some((id:string)=>!project.draft.scenes.some((scene:Scene)=>scene.id===id))||scenes.some((scene,index)=>!body.sceneIds.includes(scene.id)&&JSON.stringify(scene)!==JSON.stringify(project.draft.scenes[index]))) throw Error();
      const proposal={_id:new ObjectId(),ownerId,projectId:project._id,baseVersion:project.draftVersion,instruction:body.instruction,sceneIds:body.sceneIds,previousScenes:project.draft.scenes,scenes,status:'pending',createdAt:new Date()};
      await databaseClient().db().collection('proposals').insertOne(proposal);
      return Response.json({id:proposal._id.toHexString(),baseVersion:proposal.baseVersion,scenes:proposal.scenes});
    }catch{return fail(502,'Revision response could not be validated. Try again.');}
  });
}
