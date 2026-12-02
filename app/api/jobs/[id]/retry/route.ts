import {ObjectId} from 'mongodb';
import {fail,projects,withOwner} from '../../../../lib/projects';
import {jobs,publicJob} from '../../../../lib/jobs';
import {dispatchJob} from '../../../../lib/inngest';

export function POST(request:Request,context:{params:Promise<{id:string}>}) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    const key=request.headers.get('Idempotency-Key');
    if(!ObjectId.isValid(id))return fail(404,'Job unavailable');
    if(!key||key.length>200)return fail(422,'Provide an Idempotency-Key');
    const job=await jobs().findOne({_id:new ObjectId(id),ownerId});
    if(!job||!await projects().findOne({_id:job.projectId,ownerId,deletedAt:{$exists:false}}))return fail(404,'Job unavailable');
    if(job.retryKey===key)return Response.json(publicJob(job),{status:202});
    if(job.active)return fail(409,'This job is already active');
    if(job.status!=='failed')return fail(409,'Only a failed job can be retried');
    const queued=await jobs().findOneAndUpdate({_id:job._id,ownerId,active:false,status:'failed'},{$set:{active:true,status:'queued',progress:0,error:null,retryKey:key,retriedAt:new Date()},$inc:{attempt:1},$unset:{dispatchedAt:''}},{returnDocument:'after'});
    if(!queued)return fail(409,'Job state changed. Refresh and try again.');
    try {await dispatchJob(String(job._id));}catch{/* The outbox recovery function delivers this accepted retry. */}
    return Response.json(publicJob(queued),{status:202});
  });
}
