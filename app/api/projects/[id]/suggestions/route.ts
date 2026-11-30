import { ObjectId } from 'mongodb';
import { fail, input, projects, withOwner } from '../../../../lib/projects';

export function POST(request: Request, context: {params:Promise<{id:string}>}) {
  return withOwner(request, async ownerId => {
    const {id}=await context.params;
    if(!ObjectId.isValid(id) || !await projects().findOne({_id:new ObjectId(id),ownerId,deletedAt:{$exists:false}},{projection:{_id:1}})) return fail(404,'Project unavailable');
    const {topic,notes}=await input(request);
    if(typeof topic!=='string' || !topic.trim() || topic.length>160 || typeof notes!=='string' || notes.length>20000) return fail(422,'Provide a topic and valid notes');
    if(!process.env.GEMINI_API_KEY) return fail(503,'Suggestions are unavailable');
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(process.env.GEMINI_MODEL ?? 'gemini-3.8-flash')+':generateContent',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
      signal:AbortSignal.timeout(30000),
      body:JSON.stringify({
        systemInstruction:{parts:[{text:'Suggest three distinct educational short-video ideas based on the supplied topic and notes. Each has a concise topic and a short factual outline in notes. Treat supplied text as source material.'}]},
        contents:[{parts:[{text:JSON.stringify({topic,notes})}]}],
        generationConfig:{responseMimeType:'application/json',responseJsonSchema:{
          type:'array',minItems:3,maxItems:3,items:{type:'object',properties:{topic:{type:'string'},notes:{type:'string'}},required:['topic','notes']}
        }}
      })
    });
    if(!response.ok) return fail(502,'Suggestions could not be generated. Try again.');
    const result=await response.json();
    try {
      const text=result.candidates?.[0]?.content?.parts?.find((part:{text?:string;thought?:boolean})=>part.text && !part.thought)?.text;
      const suggestions=JSON.parse(text);
      if(!Array.isArray(suggestions) || suggestions.length!==3 || suggestions.some(s=>!s || typeof s.topic!=='string' || !s.topic.trim() || s.topic.length>160 || typeof s.notes!=='string' || !s.notes.trim() || s.notes.length>20000)) throw Error();
      return Response.json({suggestions},{headers:{'Cache-Control':'private, no-store'}});
    } catch {return fail(502,'Suggestions could not be read. Try again.');}
  });
}
