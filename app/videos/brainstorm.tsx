'use client';

import { useEffect, useId, useState } from 'react';

type Idea={topic:string;notes:string};
type Voice={id:string;name:string;previewUrl:string};
export function Brainstorm({id,idea,onUse,voiceId,onVoice}:{id:string;idea:Idea;onUse:(idea:Idea)=>void;voiceId:string;onVoice:(id:string)=>void}) {
  const label=useId();
  const [voices,setVoices]=useState<Voice[]>([]);
  const [voiceError,setVoiceError]=useState('');
  const [suggestions,setSuggestions]=useState<Idea[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function loadVoices(){
    setVoiceError('');
    try {
      const response=await fetch('/api/voices');
      if(!response.ok) throw Error();
      setVoices((await response.json()).voices);
    } catch {setVoiceError('Voice previews could not be loaded.');}
  }
  useEffect(()=>{void loadVoices();},[]);
  async function suggest(){
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/projects/'+id+'/suggestions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(idea)});
      if(!response.ok) throw Error();
      setSuggestions((await response.json()).suggestions);
    }catch{setError('Could not generate ideas. Your draft is kept. Try again.');}
    finally{setBusy(false);}
  }
  const voice=voices.find(v=>v.id===voiceId);
  return <>
    <label htmlFor={label}>Narration voice</label>
    <select id={label} value={voiceId} onChange={event=>onVoice(event.target.value)}>
      {!voice && <option value={voiceId}>{voiceId} — preview unavailable</option>}
      {voices.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
    {voice && <audio key={voice.id} controls preload="none" src={voice.previewUrl} aria-label={'Preview '+voice.name} onError={()=>setVoiceError('This voice preview could not be played.')}/>}
    {voiceError && <p role="status">{voiceError} <button onClick={loadVoices}>Retry previews</button></p>}
    <p><button disabled={busy || !idea.topic.trim()} onClick={suggest}>{busy?'Generating ideas…':'Suggest ideas'}</button></p>
    {error && <p role="alert">{error}</p>}
    {suggestions.map((suggestion,index)=><article key={index}><h3>{suggestion.topic}</h3><p>{suggestion.notes}</p>
      <button onClick={()=>{if(window.confirm('Replace your topic and notes with this suggestion?'))onUse(suggestion);}}>Use suggestion</button>
    </article>)}
  </>;
}
