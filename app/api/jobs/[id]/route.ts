import {ObjectId} from 'mongodb';
import {fail,projects,withOwner} from '../../../lib/projects';
import {jobs,publicJob} from '../../../lib/jobs';

async function handle(request:Request,context:{params:Promise<{id:string}>},cancel=false) {
  return withOwner(request,async ownerId=>{
    const {id}=await context.params;
    if(!ObjectId.isValid(id))return fail(404,'Job unavailable');
    const job=await jobs().findOne({_id:new ObjectId(id),ownerId});
    if(!job||!await projects().findOne({_id:job.projectId,ownerId,deletedAt:{$exists:false}}))return fail(404,'Job unavailable');
    if(cancel) {
      await jobs().updateOne({_id:job._id,ownerId,active:true},{$set:{active:false,status:'cancelled',finishedAt:new Date()}});
      return Response.json(publicJob((await jobs().findOne({_id:job._id,ownerId}))!));
    }
    return Response.json(publicJob(job),{headers:{'Cache-Control':'no-store'}});
  });
}
export const GET=(request:Request,context:{params:Promise<{id:string}>})=>handle(request,context);
export const DELETE=(request:Request,context:{params:Promise<{id:string}>})=>handle(request,context,true);
