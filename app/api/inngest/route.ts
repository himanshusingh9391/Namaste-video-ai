import {serve} from 'inngest/next';
import {generateJob,inngest,recoverDispatch} from '../../lib/inngest';
export const {GET,POST,PUT}=serve({client:inngest,functions:[generateJob,recoverDispatch]});
