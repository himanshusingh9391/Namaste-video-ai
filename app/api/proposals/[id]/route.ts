import { ObjectId } from 'mongodb';
import { databaseClient } from '../../../lib/auth';
import { fail, input, projects, withOwner } from '../../../lib/projects';

export function POST(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)) return fail(404,'Revision unavailable');
    const body=await input(request);
    if(!['apply','discard','restore'].includes(body.action)||!Number.isSafeInteger(body.expectedVersion)) return fail(422,'Invalid revision action');
    const session=databaseClient().startSession();
    try { return await session.withTransaction(async()=>{
    const proposal=await databaseClient().db().collection('proposals').findOne({_id:new ObjectId(id),ownerId,status:body.action==='restore'?'applied':'pending'},{session});
    if(!proposal) return fail(404,'Revision unavailable');
    if(body.action==='discard') {
      await databaseClient().db().collection('proposals').updateOne({_id:proposal._id,status:'pending'},{$set:{status:'discarded',discardedAt:new Date()}},{session});
      return Response.json({status:'discarded'});
    }
    if((body.action==='restore'?proposal.appliedVersion:proposal.baseVersion)!==body.expectedVersion) return fail(409,'Storyboard changed. Reload before applying this revision.');
    const scenes=body.action==='restore'?proposal.previousScenes:proposal.scenes;
    if(!Array.isArray(scenes)) return fail(409,'Previous storyboard unavailable');
    const now=new Date();
    const result=await projects().updateOne({_id:proposal.projectId,ownerId,deletedAt:{$exists:false},draftVersion:body.expectedVersion},{$set:{'draft.scenes':scenes,updatedAt:now,lastStage:'storyboard'},$inc:{draftVersion:1}},{session});
    if(!result.matchedCount) return fail(409,'Storyboard changed. Reload before applying this revision.');
    await databaseClient().db().collection('proposals').updateOne({_id:proposal._id},{$set:{status:body.action==='restore'?'restored':'applied',appliedAt:now,appliedVersion:body.expectedVersion+1}},{session});
    return Response.json({status:body.action==='restore'?'restored':'applied',draftVersion:body.expectedVersion+1,scenes});
    }); } finally {await session.endSession();}
  });
}
