export type Scene={id:string;narration:string;onScreenText:string;visualDescription:string;durationSeconds:number};

export async function generateStoryboard(draft:{topic:string;notes:string;voiceId:string}) {
  if(!process.env.GEMINI_API_KEY) throw new Error('Storyboard planning is unavailable');
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(process.env.GEMINI_MODEL ?? 'gemini-3-flash-preview')+':generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},signal:AbortSignal.timeout(45000),
    body:JSON.stringify({systemInstruction:{parts:[{text:'Create a 60 to 90 second vertical educational-video storyboard. Respond only as a JSON array of 5 to 8 scenes. Each scene must have narration, onScreenText, visualDescription and durationSeconds. Use concrete, accurate visuals. Total duration must be 60 through 90 seconds. Do not return code.'}]},
      contents:[{parts:[{text:JSON.stringify(draft)}]}],generationConfig:{thinkingConfig:{thinkingLevel:'minimal'},maxOutputTokens:5000,responseMimeType:'application/json'}})
  });
  if(!response.ok) throw new Error('Storyboard provider unavailable');
  const result=await response.json();
  const raw=JSON.parse(result.candidates?.[0]?.content?.parts?.find((part:{text?:string})=>part.text)?.text);
  if(!Array.isArray(raw)||raw.length<5||raw.length>8) throw new Error('Invalid scene count');
  const scenes:Scene[]=raw.map((scene,index)=>({id:'scene-'+(index+1),narration:scene?.narration,onScreenText:scene?.onScreenText,visualDescription:scene?.visualDescription,durationSeconds:scene?.durationSeconds}));
  const total=scenes.reduce((sum,scene)=>sum+scene.durationSeconds,0);
  if(scenes.some(scene=>typeof scene.narration!=='string'||!scene.narration.trim()||scene.narration.length>1200||typeof scene.onScreenText!=='string'||scene.onScreenText.length>220||typeof scene.visualDescription!=='string'||!scene.visualDescription.trim()||scene.visualDescription.length>1000||!Number.isFinite(scene.durationSeconds)||scene.durationSeconds<4||scene.durationSeconds>25)||total<60||total>90) throw new Error('Invalid storyboard response');
  return {scenes,totalDurationSeconds:total};
}
