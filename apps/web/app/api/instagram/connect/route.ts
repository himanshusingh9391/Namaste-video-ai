import {connect} from '@/src/instagram/http';export const runtime='nodejs';export async function GET(request:Request){return connect(request)}
