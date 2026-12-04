import {randomUUID} from 'node:crypto';
import {createDatabaseConnection} from '../src/db/client';
import {readDatabaseConfig} from '../src/db/config';
import {generationService,runGenerationJob} from '../src/jobs/service';
import {localExecutionAdapters} from '../src/jobs/local-render';
import {videoService} from '../src/videos/service';
import {projectId as projectSchema} from '../src/projects/contracts';
import {cloudinaryStore} from '../src/storage/cloudinary';
import {spokenText} from '../../../src/plan-v2/compiler';
import {canonical} from '../src/projects/service';

// Explicit operator test: consumes free credits only, and requires an existing approval.
const projectId=projectSchema.parse(process.argv[2]);
const connection=createDatabaseConnection(readDatabaseConfig());
try{
 const response=await fetch('https://api.elevenlabs.io/v1/user/subscription',{headers:{'xi-api-key':process.env.ELEVENLABS_API_KEY??''},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('FREE_PLAN_CHECK_FAILED');
 const subscription=await response.json();
 if(subscription.tier!=='free'||subscription.can_extend_character_limit!==false||subscription.max_credit_limit_extension!==0)throw Error('FREE_PLAN_REQUIRED');
 const {db,client}=await connection.get();
 const project=await db.collection('projects').findOne({_id:projectId as never,deletedAt:null});
 if(!project)throw Error('PROJECT_NOT_FOUND');
 const draft=await db.collection('drafts').findOne({projectId,ownerId:project.ownerId});
 const approval=await db.collection('approvals').findOne({projectId,ownerId:project.ownerId,kind:'story'},{sort:{approvedAt:-1}});
 if(!draft||!approval)throw Error('APPROVAL_REQUIRED');
 const source=await db.collection('storyboards').findOne({_id:approval.subjectId,ownerId:project.ownerId,projectId});
 if(!source)throw Error('STORYBOARD_NOT_FOUND');
 const characters=source.content.scenes.reduce((n:number,s:{narration:string})=>n+s.narration.length,0);
 if(!Number.isFinite(subscription.character_count)||!Number.isFinite(subscription.character_limit)||subscription.character_limit-subscription.character_count<characters*2)throw Error('INSUFFICIENT_FREE_QUOTA');
 const service=generationService(db,client);
 const latest=await service.latest(project.ownerId,projectId);
 if(latest&&['queued','running','cancel_requested'].includes(latest.state))throw Error('ACTIVE_JOB_EXISTS');
 const job=await service.create(project.ownerId,projectId,randomUUID(),{storyboardId:source._id.toString(),approvalId:approval._id.toString(),expectedDraftRevision:draft.revision,expectedDraftHash:draft.contentHash,expectedContentHash:source.contentHash,confirm:true,acknowledgePossibleRepeat:true});
 console.log(JSON.stringify({event:'job_created',jobId:job.data.id}));
 const adapters=await localExecutionAdapters();
 if(process.argv[3]){
  const old=await db.collection('generationJobs').findOne({_id:process.argv[3] as never,projectId,ownerId:project.ownerId});
  const fresh=await db.collection('generationJobs').findOne({_id:job.data.id as never});
  if(!old||!fresh||old.inputHash!==fresh.inputHash)throw Error('RECOVERY_INPUT_MISMATCH');
  const cached=new Map<string,any>();const store=cloudinaryStore();
  for(const scene of source.content.scenes){
   const row=await db.collection('speechStages').findOne({jobId:old._id,sceneId:scene.id,state:'stored'});
   if(!row?.result)throw Error('RECOVERY_SPEECH_MISSING');const r=row.result;
   cached.set(spokenText(scene).text,JSON.parse(Buffer.from(await store.read(row.objectKey,r.bytes,r.sha256,'application/json')).toString()));
  }
  adapters.speech=async(text,config)=>{if(canonical(config)!==canonical(old.inputSnapshot.renderConfig)||!cached.has(text))throw Error('RECOVERY_INPUT_MISMATCH');return cached.get(text);};
 }
 await runGenerationJob(db,client,job.data.id,undefined,undefined,adapters);
 const result=await service.get(project.ownerId,job.data.id);
 console.log(JSON.stringify({event:'job_finished',state:result.state,errorCode:result.errorCode}));
 if(result.state!=='succeeded')process.exitCode=1;
 else {const versions=await videoService(db,client).list(project.ownerId,projectId,20);console.log(JSON.stringify({event:'video_ready',versions:versions.data.map(v=>({id:v.id,duration:v.duration}))}));}
}catch(error){const message=error instanceof Error?error.message:'';console.error(JSON.stringify({event:'acceptance_failed',code:/^[A-Z_]+$/.test(message)?message:'ACCEPTANCE_FAILED'}));process.exitCode=1;}
finally{await connection.close();}
