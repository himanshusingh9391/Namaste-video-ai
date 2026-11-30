import { ObjectId } from 'mongodb';
import { fail, input, projects, withOwner } from '../../../../lib/projects';

type Scene = {id:string;narration:string;onScreenText:string;visualDescription:string;durationSeconds:number};
export function PATCH(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)) return fail(404,'Project unavailable');
    const body=await input(request);
    const scenes=body.scenes;
    if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1||!Array.isArray(scenes)||scenes.length<5||scenes.length>8) return fail(422,'Invalid storyboard');
    const valid=scenes.every((scene:Scene,index:number)=>scene&&scene.id==='scene-'+(index+1)&&typeof scene.narration==='string'&&scene.narration.trim()&&scene.narration.length<=1200&&typeof scene.onScreenText==='string'&&scene.onScreenText.length<=220&&typeof scene.visualDescription==='string'&&scene.visualDescription.trim()&&scene.visualDescription.length<=1000&&Number.isFinite(scene.durationSeconds)&&scene.durationSeconds>=4&&scene.durationSeconds<=25);
    const total=scenes.reduce((sum:number,scene:Scene)=>sum+scene.durationSeconds,0);
    if(!valid||total<60||total>90) return fail(422,'Storyboard must contain valid scenes totalling 60–90 seconds');
    const now=new Date();
    const result=await projects().updateOne({_id:new ObjectId(id),ownerId,deletedAt:{$exists:false},draftVersion:body.expectedVersion},{$set:{'draft.scenes':scenes,updatedAt:now,lastStage:'storyboard'},$inc:{draftVersion:1}});
    if(!result.matchedCount){const exists=await projects().findOne({_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}},{projection:{_id:1}});return fail(exists?409:404,exists?'Storyboard changed. Reload before saving.':'Project unavailable');}
    return Response.json({draftVersion:body.expectedVersion+1,totalDurationSeconds:total,savedAt:now});
  });
}
