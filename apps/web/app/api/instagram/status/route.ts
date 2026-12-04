import {status} from '@/src/instagram/status';
export const runtime = 'nodejs';
export async function GET() { return Response.json(status(), {headers: {'cache-control': 'no-store'}}); }
