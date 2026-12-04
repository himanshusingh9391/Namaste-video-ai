import {handlePreferences} from '@/src/preferences/http';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){return handlePreferences(request)}
export async function PATCH(request:Request){return handlePreferences(request)}
