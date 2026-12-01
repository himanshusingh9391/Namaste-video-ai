import {createHash} from 'node:crypto';
import {MongoServerError,ObjectId} from 'mongodb';
import {databaseClient} from '../../../../lib/auth';
import {fail,input,projects,withOwner} from '../../../../lib/projects';
import {ensureJobIndexes,jobs,publicJob} from '../../../../lib/jobs';
import {dispatchJob,jobsConfigured} from '../../../../lib/inngest';

export function GET(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id)||!await projects().findOne({_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}}))return fail(404,'Project unavailable');
    const job=await jobs().findOne({projectId:new ObjectId(id),ownerId},{sort:{createdAt:-1}});
    return Response.json({job:job?publicJob(job):null},{headers:{'Cache-Control':'no-store'}});
  });
}
export function POST(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id))return fail(404,'Project unavailable');
    const body=await input(request),key=request.headers.get('Idempotency-Key');
    if(!key||key.length>200||!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1)return fail(422,'Provide a creation key and saved draft version');
    if(!jobsConfigured()||!process.env.GEMINI_API_KEY)return fail(503,'Background generation is not configured');
    await ensureJobIndexes();
    const _id=new ObjectId(createHash('sha256').update(JSON.stringify([ownerId,id,key])).digest('hex').slice(0,24));
    const session=databaseClient().startSession();
    try {
      const response=await session.withTransaction(async()=>{
        const project=await projects().findOne({_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}},{session});
        if(!project)return fail(404,'Project unavailable');
        const existing=await jobs().findOne({_id,ownerId},{session});
        if(existing)return existing.baseVersion===body.expectedVersion?Response.json(publicJob(existing),{status:202}):fail(409,'Creation key already used');
        if(project.draftVersion!==body.expectedVersion)return fail(409,'Draft changed. Review the saved version.');
        if(await jobs().findOne({projectId:project._id,active:true},{session}))return fail(409,'This project already has an active job');
        await projects().updateOne({_id:project._id,draftVersion:body.expectedVersion},{$set:{lastGenerationJobId:_id}},{session});
        const job={_id,ownerId,projectId:project._id,kind:'storyboard',baseVersion:body.expectedVersion,input:{topic:project.draft.topic??project.title,notes:project.draft.notes??'',voiceId:project.draft.voiceId??'daniel'},active:true,status:'queued',progress:0,attempt:1,createdAt:new Date()};
        await jobs().insertOne(job,{session});
        return Response.json(publicJob(job),{status:202});
      });
      if(response.status===202) {try {await dispatchJob(String(_id));}catch{/* The durable outbox retries after the provider recovers. */}}
      return response;
    } catch(error) {
      if(error instanceof MongoServerError&&error.code===11000)return fail(409,'This project already has an active job');
      throw error;
    } finally {await session.endSession();}
  });
}
