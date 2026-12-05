import 'server-only';
import {Inngest} from 'inngest';
import {getDatabase} from '../db/client';
import {dispatchJobs} from './dispatch';
import {jobId} from './contracts';
import {runGenerationJob} from './service';
import {runStoryboardJob} from '../storyboards/worker';
import {hostedProvider} from '../storyboards/provider';
export const inngest=new Inngest({id:'namastevideo-development',isDev:process.env.NODE_ENV!=='production'&&process.env.INNGEST_DEV==='1'});
export const generationFunction=inngest.createFunction({id:'generation-render',triggers:[{event:'namaste/generation.requested'}],retries:2},async({event,step})=>{
 const id=jobId.parse(event.data.jobId);
 return step.run('execute-generation',async()=>{
  const {db,client}=await getDatabase();
  const {localExecutionAdapters}=await import('./local-render');
  const adapters=await localExecutionAdapters();
  const claimed=await runGenerationJob(db,client,id,undefined,undefined,adapters);
  return {jobId:id,execution:claimed?'vercel-function':'not-claimed'};
 });
});
export const storyboardFunction=inngest.createFunction({id:'storyboard-worker',triggers:[{event:'namaste/storyboard.requested'},{cron:'* * * * *'}],retries:2},async({step})=>step.run('execute-storyboard',async()=>{
 const {db,client}=await getDatabase();
 const claimed=await runStoryboardJob(db,client,model=>hostedProvider(model));
 return {execution:claimed?'claimed':'idle'};
}));
export const dispatchFunction=inngest.createFunction({id:'generation-outbox',triggers:[{cron:'* * * * *'}],retries:2},async({step})=>step.run('dispatch-and-reconcile',async()=>{const {db,client}=await getDatabase();return dispatchJobs(db,client,event=>inngest.send(event));}));
