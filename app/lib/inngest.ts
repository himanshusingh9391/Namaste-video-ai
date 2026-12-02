import {Inngest} from 'inngest';
import {ObjectId} from 'mongodb';
import {finishStoryboard,jobs} from './jobs';
import {generateStoryboard} from './storyboard-planner';

export const inngest=new Inngest({id:'namaste-video'});
export const jobsConfigured=()=>process.env.INNGEST_DEV==='1'||Boolean(process.env.INNGEST_EVENT_KEY&&process.env.INNGEST_SIGNING_KEY);

export async function dispatchJob(id:string) {
  const job=await jobs().findOne({_id:new ObjectId(id),active:true,status:'queued'});
  if(!job)return;
  await inngest.send({id:`storyboard-${id}-${job.attempt}`,name:'namaste/storyboard.requested',data:{jobId:id,attempt:job.attempt,attemptId:`${id}-${job.attempt}`,projectId:String(job.projectId)}});
  await jobs().updateOne({_id:job._id,active:true,attempt:job.attempt},{$set:{dispatchedAt:new Date()}});
}

export const generateJob=inngest.createFunction({id:'generate-storyboard',triggers:{event:'namaste/storyboard.requested'},retries:2,
  concurrency:{limit:1,key:'event.data.projectId'},idempotency:'event.data.attemptId',
  onFailure:async({event})=>{
    const id=event.data.event.data.jobId;
    if(typeof id==='string'&&ObjectId.isValid(id))await jobs().updateOne({_id:new ObjectId(id),active:true,attempt:event.data.event.data.attempt},{$set:{status:'failed',active:false,error:'Generation failed after retries. Your previous storyboard is preserved.',finishedAt:new Date()}});
  }
},async({event,step})=>{
  const id=event.data.jobId;
  if(typeof id!=='string'||!ObjectId.isValid(id))return {status:'invalid'};
  const claimed=await step.run('claim-job',async()=>{
    const job=await jobs().findOneAndUpdate({_id:new ObjectId(id),active:true,attempt:event.data.attempt},{$set:{status:'running',progress:25,startedAt:new Date()}},{returnDocument:'after'});
    if(!job)return null;
    return job.input;
  });
  if(!claimed)return {status:'inactive'};
  const result=await step.run('generate-validated-scenes',async()=>{
    if(!await jobs().findOne({_id:new ObjectId(id),active:true,attempt:event.data.attempt}))return null;
    return generateStoryboard(claimed);
  });
  if(!result)return {status:'inactive'};
  return step.run('save-if-current',()=>finishStoryboard(id,result,event.data.attempt));
});

export const recoverDispatch=inngest.createFunction({id:'recover-generation-outbox',triggers:{cron:'* * * * *'},retries:2},async({step})=>{
  return step.run('dispatch-pending',async()=>{
    const pending=await jobs().find({active:true,status:'queued',dispatchedAt:{$exists:false}}).sort({createdAt:1}).limit(50).toArray();
    for(const job of pending)await dispatchJob(String(job._id));
    return {dispatched:pending.length};
  });
});
