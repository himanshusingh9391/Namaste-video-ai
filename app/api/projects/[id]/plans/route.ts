import { ObjectId } from 'mongodb';
import { fail, input, projects, withOwner } from '../../../../lib/projects';

type Scene = {id:string;narration:string;onScreenText:string;visualDescription:string;durationSeconds:number};

export function POST(request: Request, context: {params:Promise<{id:string}>}) {
  return withOwner(request, async ownerId => {
    const {id} = await context.params;
    if (!ObjectId.isValid(id)) return fail(404,'Project unavailable');
    const body = await input(request);
    if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) return fail(422,'Invalid project version');
    const filter = {_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}};
    const project = await projects().findOne(filter);
    if (!project) return fail(404,'Project unavailable');
    if (project.draftVersion !== body.expectedVersion) return fail(409,'Draft changed. Review the saved version.');
    if (!process.env.GEMINI_API_KEY) return fail(503,'Storyboard planning is unavailable');
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(process.env.GEMINI_MODEL ?? 'gemini-3-flash-preview')+':generateContent', {
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},signal:AbortSignal.timeout(45000),
      body:JSON.stringify({
        systemInstruction:{parts:[{text:'Create a 60 to 90 second vertical educational-video storyboard. Respond only as a JSON array of 5 to 8 scenes. Each scene must have narration, onScreenText, visualDescription and durationSeconds. Use concrete, accurate visuals. Total duration must be 60 through 90 seconds. Do not return code.'}]},
        contents:[{parts:[{text:JSON.stringify({topic:project.draft.topic,notes:project.draft.notes,voiceId:project.draft.voiceId})}]}],
        generationConfig:{thinkingConfig:{thinkingLevel:'minimal'},maxOutputTokens:5000,responseMimeType:'application/json'}
      })
    });
    if (!response.ok) return fail(502,'Storyboard could not be generated. Try again.');
    try {
      const result=await response.json();
      const raw=JSON.parse(result.candidates?.[0]?.content?.parts?.find((part:{text?:string})=>part.text)?.text);
      if (!Array.isArray(raw) || raw.length<5 || raw.length>8) throw Error();
      const scenes:Scene[]=raw.map((scene,index)=>({id:'scene-'+(index+1),narration:scene?.narration,onScreenText:scene?.onScreenText,visualDescription:scene?.visualDescription,durationSeconds:scene?.durationSeconds}));
      const total=scenes.reduce((sum,scene)=>sum+scene.durationSeconds,0);
      if (scenes.some(scene=>typeof scene.narration!=='string'||!scene.narration.trim()||scene.narration.length>1200||typeof scene.onScreenText!=='string'||scene.onScreenText.length>220||typeof scene.visualDescription!=='string'||!scene.visualDescription.trim()||scene.visualDescription.length>1000||!Number.isFinite(scene.durationSeconds)||scene.durationSeconds<4||scene.durationSeconds>25)||total<60||total>90) throw Error();
      const now=new Date();
      const saved=await projects().updateOne({...filter,draftVersion:body.expectedVersion},{$set:{'draft.scenes':scenes,lastStage:'storyboard',updatedAt:now},$inc:{draftVersion:1}});
      if (!saved.matchedCount) return fail(409,'Draft changed. Review the saved version.');
      return Response.json({scenes,totalDurationSeconds:total,draftVersion:body.expectedVersion+1,savedAt:now});
    } catch { return fail(502,'Storyboard response could not be validated. Try again.'); }
  });
}
