import {ObjectId} from 'mongodb';
import {databaseClient} from './auth';
import {projects} from './projects';
import type {Scene} from './storyboard-planner';

export const jobs=()=>databaseClient().db().collection('generationJobs');
export async function ensureJobIndexes() {
  await jobs().createIndex({projectId:1},{unique:true,partialFilterExpression:{active:true},name:'one_active_project_job'});
  await jobs().createIndex({active:1,status:1,createdAt:1});
}
export function publicJob(job:Record<string,any>) {
  return {id:String(job._id),kind:job.kind,status:job.status,progress:job.progress,attempt:job.attempt ?? 1,active:job.active,error:job.error ?? null,result:job.result ?? null};
}
export async function finishStoryboard(jobId:string,result:{scenes:Scene[];totalDurationSeconds:number},attempt:number) {
  const session=databaseClient().startSession();
  try {return await session.withTransaction(async()=>{
    const job=await jobs().findOne({_id:new ObjectId(jobId),active:true,attempt},{session});
    if(!job)return {status:'inactive'};
    const now=new Date();
    const saved=await projects().updateOne({_id:job.projectId,ownerId:job.ownerId,deletedAt:{$exists:false},draftVersion:job.baseVersion},{$set:{'draft.scenes':result.scenes,lastStage:'storyboard',updatedAt:now},$inc:{draftVersion:1}},{session});
    const status=saved.matchedCount?'succeeded':'stale';
    await jobs().updateOne({_id:job._id,active:true},{$set:{status,active:false,progress:100,finishedAt:now,
      ...(saved.matchedCount?{result:{...result,draftVersion:job.baseVersion+1}}:{error:'Draft changed while generating. Your current storyboard was preserved.'})}},{session});
    return {status};
  });}finally{await session.endSession();}
}
