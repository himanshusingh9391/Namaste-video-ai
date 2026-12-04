import {createDatabaseConnection} from '../src/db/client';
import {readDatabaseConfig} from '../src/db/config';
import {cloudinaryStore} from '../src/storage/cloudinary';
import {compileV2} from '../../../src/plan-v2/compiler';
const connection=createDatabaseConnection(readDatabaseConfig());
try{
 const {db}=await connection.get();const job=await db.collection('generationJobs').findOne({_id:process.argv[2] as never});
 if(!job)throw Error('JOB_NOT_FOUND');const speech:Record<string,any>={};const store=cloudinaryStore();
 for(const row of await db.collection('speechStages').find({jobId:job._id}).toArray()){
  if(!row.result)throw Error('SPEECH_MISSING');const r=row.result;
  speech[row.sceneId]=JSON.parse(Buffer.from(await store.read(row.objectKey,r.bytes,r.sha256,'application/json')).toString());
 }
 console.log(JSON.stringify({durations:Object.fromEntries(Object.entries(speech).map(([id,s])=>[id,s.duration]))}));
 try{const result=compileV2(job.inputSnapshot.plan,{notes:job.inputSnapshot.notes,voicePreset:job.inputSnapshot.voicePreset},speech);console.log(JSON.stringify({frames:result.frames}));}
 catch(error){console.log(JSON.stringify({compilerError:error instanceof Error?error.message:'UNKNOWN'}));}
}finally{await connection.close();}
