import 'server-only';
import type {Db} from 'mongodb';
import {z} from 'zod';
const input=z.object({timezone:z.string().min(1).max(100),defaultVoicePreset:z.literal('daniel-test')}).strict();
export const preferencesView=input.extend({revision:z.number().int().positive()}).strict();
export function preferenceService(db:Db){const c=db.collection('preferences');return {async get(ownerId:string){const row=await c.findOne({ownerId});return preferencesView.parse({revision:row?.revision??1,timezone:row?.timezone??'Asia/Kolkata',defaultVoicePreset:row?.defaultVoicePreset??'daniel-test'});},async save(ownerId:string,revision:number,raw:unknown){const next=input.parse(raw);const current=await c.findOne({ownerId});if(current&&current.revision!==revision)throw new Error('REVISION_CONFLICT');const value=revision+1;await c.updateOne({ownerId},{$set:{ownerId,...next,revision:value}},{upsert:true});return preferencesView.parse({...next,revision:value});}};}
