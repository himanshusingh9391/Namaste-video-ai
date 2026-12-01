import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { databaseClient } from '../../../../lib/auth';
import { fail, input, projects, withOwner } from '../../../../lib/projects';

export function POST(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)) return fail(404,'Project unavailable');
    const body=await input(request);
    if(!Number.isSafeInteger(body.expectedVersion)) return fail(422,'Invalid project version');
    const revisions=databaseClient().db().collection('revisions');
    await revisions.createIndex({projectId:1,approvedDraftVersion:1},{unique:true});
    const session=databaseClient().startSession();
    try { return await session.withTransaction(async()=>{
    const project=await projects().findOne({_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}},{session});
    if(!project) return fail(404,'Project unavailable');
    if(project.draftVersion!==body.expectedVersion) return fail(409,'Storyboard changed. Review the saved version.');
    if(!Array.isArray(project.draft.scenes)||!project.draft.scenes.length) return fail(422,'Create a storyboard before approval');
    const now=new Date();
    const revision={_id:new ObjectId(),ownerId,projectId:project._id,approvedDraftVersion:project.draftVersion,scenes:project.draft.scenes,notes:project.draft.notes,voiceId:project.draft.voiceId,contentHash:createHash('sha256').update(JSON.stringify(project.draft)).digest('hex'),approvedAt:now};
    if(await revisions.findOne({projectId:project._id,approvedDraftVersion:project.draftVersion},{session})) return fail(409,'This storyboard version is already approved');
    await projects().updateOne({_id:project._id,ownerId,draftVersion:body.expectedVersion},{$set:{approvedRevisionId:revision._id}},{session});
    await revisions.insertOne(revision,{session});
    return Response.json({id:revision._id.toHexString(),approvedDraftVersion:revision.approvedDraftVersion,approvedAt:now},{status:201});
    }); } finally {await session.endSession();}
  });
}
