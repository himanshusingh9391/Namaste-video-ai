import {PrivateSession} from '@/components/private-session';import {PreferencesForm} from '@/components/preferences/form';import {requirePageUser} from '@/src/auth/page-guard';
export const dynamic='force-dynamic';export const metadata={title:'Preferences'};
export default async function Preferences(){const session=await requirePageUser();return <PrivateSession expiresAt={session.expiresAt} userId={session.user.id}><main className="container foundation"><a href="/projects">← My videos</a><p className="eyebrow">PREFERENCES</p><h1>Your defaults.</h1><PreferencesForm/></main></PrivateSession>}
