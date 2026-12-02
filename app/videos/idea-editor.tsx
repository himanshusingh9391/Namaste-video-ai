'use client';

import { Brainstorm } from './brainstorm';
import { useEffect, useId, useRef, useState } from 'react';

type Draft = {topic:string;notes:string;voiceId:string};
type Snapshot = {draft:Draft;draftVersion:number};
type Scene = {id:string;narration:string;onScreenText:string;visualDescription:string;durationSeconds:number};
type Job = {id:string;kind:string;status:'queued'|'running'|'succeeded'|'failed'|'cancelled'|'stale';progress:number;attempt:number;active:boolean;error:string|null;result:{scenes?:Scene[];totalDurationSeconds?:number;draftVersion?:number}|null};
export function IdeaEditor({id}: {id:string}) {
  const [opened,setOpened] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(()=>{if(details.current?.open)setOpened(true);},[]);
  return <details ref={details} onToggle={event=>{if(event.currentTarget.open)setOpened(true);}}>
    <summary>Edit idea</summary>{opened && <DraftEditor id={id}/>}
  </details>;
}
function DraftEditor({id}: {id:string}) {
  const fieldId = useId();
  const [snapshot,setSnapshot] = useState<Snapshot|null>(null);
  const [draft,setDraft] = useState<Draft|null>(null);
  const [message,setMessage] = useState('Loading draft…');
  const [blocked,setBlocked] = useState(false);
  const [retry,setRetry] = useState(0);
  const [planning,setPlanning] = useState(false);
  const [job,setJob] = useState<Job|null>(null);
  const [storyboard,setStoryboard] = useState<{totalDurationSeconds:number;scenes:Scene[]} | null>(null);
  const [reviewError,setReviewError] = useState('');
  const [revisionInstruction,setRevisionInstruction] = useState('');
  const [savedScenes,setSavedScenes] = useState('[]');
  const [restoreId,setRestoreId] = useState<string|null>(null);
  const [proposal,setProposal] = useState<{id:string;baseVersion:number;scenes:Scene[]} | null>(null);
  const saving = useRef(false);
  async function load() {
    try {
      const response=await fetch('/api/projects/'+id);
      if(!response.ok) throw Error();
      const project=await response.json();
      const loaded={topic:project.draft.topic ?? project.title,notes:project.draft.notes ?? '',voiceId:project.draft.voiceId ?? 'daniel'};
      setSnapshot({draft:loaded,draftVersion:project.draftVersion});
      const scenes:Scene[]=project.draft.scenes ?? [];
      setStoryboard(scenes.length?{scenes,totalDurationSeconds:scenes.reduce((sum,scene)=>sum+scene.durationSeconds,0)}:null);
      setSavedScenes(JSON.stringify(scenes));setProposal(null);setRestoreId(null);
      setDraft(loaded);setBlocked(false);setMessage('Saved');
      const jobResponse=await fetch('/api/projects/'+id+'/jobs');
      if(jobResponse.ok)setJob((await jobResponse.json()).job);
    } catch {setMessage('Could not load this project.');}
  }
  useEffect(()=>{void load();},[id]);
  useEffect(()=>{
    if(!job?.active)return;
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch('/api/jobs/'+job.id);
        if(!response.ok)throw Error();
        const next:Job=await response.json();
        setJob(next);
        if(next.status==='succeeded') {setBlocked(true);setMessage('Storyboard saved. Your current input is preserved. Load the saved version to review the result.');}
        if(next.status==='failed') setMessage(next.error ?? 'Storyboard generation failed. You can retry.');
        if(next.status==='cancelled') setMessage('Storyboard generation cancelled. Your saved idea is unchanged.');
      } catch {setMessage('Could not refresh generation status. Retrying…');setJob(current=>current?{...current}:current);}
    },1500);
    return ()=>window.clearTimeout(timer);
  },[job,id]);
  const dirty=Boolean(draft && snapshot && JSON.stringify(draft)!==JSON.stringify(snapshot.draft));
  const scenesDirty=Boolean(storyboard&&JSON.stringify(storyboard.scenes)!==savedScenes);
  useEffect(()=>{
    if(!dirty || blocked || !draft || !snapshot) return;
    const timer=setTimeout(async()=>{
      if(saving.current) return;
      saving.current=true;setMessage('Saving…');
      try {
        const response=await fetch('/api/projects/'+id+'/draft',{
          method:'PATCH',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({expectedVersion:snapshot.draftVersion,draft})
        });
        if(!response.ok) {
          setBlocked(true);
          setMessage(response.status===409 ? 'Another tab changed this project. Your input is kept here. Copy it before loading the saved version.' : 'Save failed. Your input is kept here. Retry when connected.');
          return;
        }
        const result=await response.json();
        setSnapshot({draft,draftVersion:result.draftVersion});setMessage('Saved');
      } catch {setBlocked(true);setMessage('Save failed. Your input is kept here. Retry when connected.');}
      finally {saving.current=false;}
    },700);
    return ()=>clearTimeout(timer);
  },[draft,snapshot,dirty,blocked,retry,id]);
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{if(dirty||scenesDirty){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty,scenesDirty]);
  if(!draft) return <p role="status">{message} <button onClick={load}>Retry</button></p>;
  async function plan() {
    if (!snapshot || dirty || blocked) return;
    setPlanning(true);setMessage('Creating storyboard…');
    try {
      const response=await fetch('/api/projects/'+id+'/jobs',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({expectedVersion:snapshot.draftVersion})});
      if (!response.ok) throw Error();
      setJob(await response.json());setMessage('Storyboard generation queued');setReviewError('');
    } catch {setMessage('Storyboard generation failed. Your saved idea is unchanged. Try again.');}
    finally {setPlanning(false);}
  }
  async function cancelJob() {
    if(!job)return;
    setPlanning(true);
    try {const response=await fetch('/api/jobs/'+job.id,{method:'DELETE'});if(!response.ok)throw Error();setJob(await response.json());setMessage('Storyboard generation cancelled. Your saved idea is unchanged.');}
    catch {setReviewError('Could not cancel the generation. Refresh its status and try again.');}
    finally {setPlanning(false);}
  }
  async function retryJob() {
    if(!job)return;
    setPlanning(true);setReviewError('');
    try {const response=await fetch('/api/jobs/'+job.id+'/retry',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()}});if(!response.ok)throw Error();setJob(await response.json());setMessage('Storyboard generation queued for retry.');}
    catch {setReviewError('Could not retry this generation. Refresh its status and try again.');}
    finally {setPlanning(false);}
  }
  function editScene(index:number,field:keyof Omit<Scene,'id'>,value:string) {
    if(!storyboard) return;
    const scenes=storyboard.scenes.map((scene,current)=>current===index?{...scene,[field]:field==='durationSeconds'?Number(value):value}:scene);
    setStoryboard({...storyboard,scenes,totalDurationSeconds:scenes.reduce((sum,scene)=>sum+scene.durationSeconds,0)});
  }
  async function saveStoryboard() {
    if(!storyboard||!snapshot) return;
    setPlanning(true);setReviewError('');
    try {
      const response=await fetch('/api/projects/'+id+'/scenes',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedVersion:snapshot.draftVersion,scenes:storyboard.scenes})});
      if(!response.ok) throw Error();
      const result=await response.json();
      setSavedScenes(JSON.stringify(storyboard.scenes));
      setStoryboard({...storyboard,totalDurationSeconds:result.totalDurationSeconds});setSnapshot({...snapshot,draftVersion:result.draftVersion});setMessage('Storyboard saved');
    } catch {setReviewError('Could not save the storyboard. Your edits remain here. Reload the project before retrying if another tab changed it.');}
    finally {setPlanning(false);}
  }
  async function requestRevision() {
    if(!snapshot||!storyboard||!revisionInstruction.trim()) return;
    setPlanning(true);setReviewError('');
    try {const response=await fetch('/api/projects/'+id+'/proposals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedVersion:snapshot.draftVersion,instruction:revisionInstruction,sceneIds:storyboard.scenes.map(scene=>scene.id)})});if(!response.ok)throw Error();setProposal(await response.json());}
    catch {setReviewError('Could not create a revision. Your storyboard is unchanged. Try again.');}
    finally {setPlanning(false);}
  }
  async function resolveProposal(action:'apply'|'discard'|'restore') {
    const proposalId=action==='restore'?restoreId:proposal?.id;
    if(!proposalId||!snapshot) return;
    setPlanning(true);setReviewError('');
    try {const response=await fetch('/api/proposals/'+proposalId,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,expectedVersion:snapshot.draftVersion})});if(!response.ok)throw Error();const result=await response.json();if(action!=='discard'){setStoryboard({...storyboard!,scenes:result.scenes,totalDurationSeconds:result.scenes.reduce((sum:number,scene:Scene)=>sum+scene.durationSeconds,0)});setSavedScenes(JSON.stringify(result.scenes));setRestoreId(action==='apply'?proposalId:null);setSnapshot({...snapshot,draftVersion:result.draftVersion});}setProposal(null);setRevisionInstruction('');}
    catch {setReviewError('Could not update this revision. Your storyboard remains unchanged.');}
    finally {setPlanning(false);}
  }
  async function approve() {
    if(!snapshot) return;
    setPlanning(true);setReviewError('');
    try {const response=await fetch('/api/projects/'+id+'/approval',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedVersion:snapshot.draftVersion})});if(!response.ok)throw Error();const revision=await response.json();setMessage('Approved storyboard revision '+revision.id);}
    catch {setReviewError('Could not approve this version. Review the saved storyboard and retry.');}
    finally {setPlanning(false);}
  }
  return <section className="block"><fieldset disabled={planning}><h2>Idea draft</h2>
    <label htmlFor={fieldId+"-topic"}>Topic</label><input id={fieldId+"-topic"} maxLength={160} value={draft.topic} onChange={e=>setDraft({...draft,topic:e.target.value})}/>
    <label htmlFor={fieldId+"-notes"}>Notes</label><textarea id={fieldId+"-notes"} maxLength={20000} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/>
    <Brainstorm id={id} idea={{topic:draft.topic,notes:draft.notes}} voiceId={draft.voiceId} onVoice={voiceId=>setDraft({...draft,voiceId})} onUse={idea=>setDraft({...draft,...idea})}/>
    <p><button disabled={planning || Boolean(job?.active) || dirty || scenesDirty || blocked || !draft.topic.trim()} onClick={plan}>{planning?'Creating storyboard…':'Create storyboard'}</button></p>
    {job&&<section aria-live="polite"><p>Storyboard job · {job.status} · attempt {job.attempt}{job.active?' · '+job.progress+'%':''}</p>{job.active&&<button disabled={planning} onClick={cancelJob}>Cancel generation</button>}{job.status==='failed'&&<button disabled={planning} onClick={retryJob}>Retry generation</button>}{job.error&&<p role="alert">{job.error}</p>}</section>}
    {dirty && <p>Save the idea before creating a storyboard.</p>}
    {storyboard && <section><h3>Storyboard · {storyboard.totalDurationSeconds}s</h3>{storyboard.scenes.map((scene,index)=><article key={scene.id}><h4>{scene.id}</h4>
      <label htmlFor={fieldId+'-narration-'+index}>Narration</label><textarea id={fieldId+'-narration-'+index} value={scene.narration} onChange={e=>editScene(index,'narration',e.target.value)}/>
      <label htmlFor={fieldId+'-caption-'+index}>On-screen text</label><input id={fieldId+'-caption-'+index} value={scene.onScreenText} onChange={e=>editScene(index,'onScreenText',e.target.value)}/>
      <label htmlFor={fieldId+'-visual-'+index}>Visual description</label><textarea id={fieldId+'-visual-'+index} value={scene.visualDescription} onChange={e=>editScene(index,'visualDescription',e.target.value)}/>
      <label htmlFor={fieldId+'-duration-'+index}>Estimate seconds</label><input id={fieldId+'-duration-'+index} type="number" min="4" max="25" value={scene.durationSeconds} onChange={e=>editScene(index,'durationSeconds',e.target.value)}/>
    </article>)}<button disabled={planning||dirty||blocked} onClick={saveStoryboard}>{planning?'Saving storyboard…':'Save storyboard edits'}</button>
      {scenesDirty&&<p>Save storyboard edits before requesting a revision or approving.</p>}
      <label htmlFor={fieldId+'-revision'}>Request a storyboard change</label><textarea id={fieldId+'-revision'} value={revisionInstruction} onChange={e=>setRevisionInstruction(e.target.value)} placeholder="For example, make the explanation simpler for children."/><button disabled={planning||dirty||scenesDirty||blocked||Boolean(proposal)||!revisionInstruction.trim()} onClick={requestRevision}>Propose revision</button>
      {proposal&&<section><h4>Proposed revision</h4>{proposal.scenes.map((scene,index)=><article key={scene.id}><h5>{scene.id}</h5>{(['narration','onScreenText','visualDescription','durationSeconds'] as const).map(field=>scene[field]!==storyboard.scenes[index]?.[field]&&<div key={field}><strong>{{narration:'Narration',onScreenText:'On-screen text',visualDescription:'Visual description',durationSeconds:'Duration (seconds)'}[field]}</strong><p>Current: {storyboard.scenes[index]?.[field]}</p><p>Proposed: {scene[field]}</p></div>)}</article>)}<button disabled={planning||dirty||scenesDirty||blocked||proposal.baseVersion!==snapshot?.draftVersion} onClick={()=>resolveProposal('apply')}>Apply revision</button> <button disabled={planning} onClick={()=>resolveProposal('discard')}>Discard revision</button></section>}
      {restoreId&&<button disabled={planning||dirty||scenesDirty||blocked} onClick={()=>resolveProposal('restore')}>Restore previous storyboard</button>}
      <p><button disabled={planning||dirty||scenesDirty||blocked||Boolean(proposal)} onClick={approve}>Approve this storyboard version</button></p>{reviewError&&<p role="alert">{reviewError}</p>}</section>}
    <p role="status">{message}</p>
    {blocked && <><button onClick={()=>{setBlocked(false);setRetry(v=>v+1);}}>Retry save</button>
      <button onClick={()=>{if(window.confirm('Replace your current input with the saved version?')) void load();}}>Load saved version</button></>}
  </fieldset></section>;
}
