import {disconnect} from '@/src/instagram/http';export const runtime='nodejs';export async function POST(request:Request){return disconnect(request)}
