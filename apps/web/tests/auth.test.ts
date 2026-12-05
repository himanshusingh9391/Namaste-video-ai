import {setupStoryboardRevisions} from '../src/storyboards/revision-setup';
import {setupEditableDrafts} from '../src/drafts/edit-setup';
import { setupStoryboardQueue } from '../src/storyboards/queue-setup';
import { setupStoryboards } from '../src/storyboards/setup';
import assert from 'node:assert/strict';
import { setupIdeas } from '../src/ideas/setup';
import { setupDrafts } from '../src/drafts/setup';
import { checkDrafts } from '../scripts/drafts-check';
import { before, after, test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { setupProjects } from '../src/projects/setup';
import { setupDatabase } from '../src/db/setup';
import { readAuthConfig } from '../src/auth/config';
import { createAuth } from '../src/auth/engine';
import { assertAuthReady, setupAuth } from '../src/auth/setup';
import { provisionUser, disableUser } from '../src/auth/operator';
import { handleSession, type SessionAction } from '../src/auth/http';
import { LoginLimited, reserveLogin } from '../src/auth/throttle';
import { recoverPassword } from '../src/auth/recovery';
import { safeReturnTo } from '../src/auth/navigation';
import { betterAuth } from 'better-auth';
import { authOptions } from '../src/auth/engine';

let replica: MongoMemoryReplSet;
let client: MongoClient;
let dependencies: Parameters<typeof handleSession>[2];
let web: ChildProcess | undefined;
const config = { origin: 'http://127.0.0.1:3002', secure: false, secret: randomBytes(48).toString('base64url') };
const account = { email: 'tester@example.test', name: 'Local Tester', password: 'Fixture-only-password-937!' };
const dbName = 'namastevideo_auth_test';
before(async () => {
  replica = await MongoMemoryReplSet.create({ binary: { version: '8.0.17' }, replSet: { count: 1, ip: '127.0.0.1', storageEngine: 'wiredTiger' } });
  client = await new MongoClient(replica.getUri(), { promoteLongs: false, monitorCommands: true }).connect();
  const db = client.db(dbName);
  await setupDatabase(db);
  await setupProjects(db);
  await setupDrafts(db);
  await setupIdeas(db);
  await setupStoryboards(db); await setupStoryboardQueue(db);await setupEditableDrafts(db);await setupStoryboardRevisions(db);
  await setupAuth(db, client, config);
  await provisionUser(db, client, config, account);
  const auth = createAuth(db, client, config);
  dependencies = async () => ({ db, config, auth });
}, { timeout: 180_000 });
async function stopWeb() {
  if (web && web.exitCode === null) {
    const finished = new Promise<void>(resolve => web!.once('exit', () => resolve()));
    if(process.platform==='win32'&&web.pid){await new Promise<void>(resolve=>execFile('taskkill',['/PID',String(web!.pid),'/T','/F'],()=>resolve()));}
    else web.kill('SIGTERM');
    await finished;
  }
}
after(async () => { await stopWeb(); await client?.close(); await replica?.stop(); });

function request(action: SessionAction, body: unknown = {}, cookie = '', origin: string | null = config.origin) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (origin !== null) headers.set('Origin', origin);
  if (cookie) headers.set('Cookie', cookie);
  return new Request(`${config.origin}/api/session${action === 'read' ? '' : `/${action}`}`, {
    method: action === 'read' ? 'GET' : 'POST', headers, ...(action === 'read' ? {} : { body: JSON.stringify(body) }),
  });
}
const call = (action: SessionAction, body: unknown = {}, cookie = '', origin: string | null = config.origin) => handleSession(request(action, body, cookie, origin), action, dependencies);
const cookies = (response: Response) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');

test('production requires HTTPS and a strong configured secret', () => {
  assert.throws(() => readAuthConfig({ BETTER_AUTH_SECRET: 'short' }));
  assert.throws(() => readAuthConfig({ BETTER_AUTH_SECRET: config.secret, BETTER_AUTH_URL: config.origin, NODE_ENV: 'production' }));
  assert.equal(readAuthConfig({ BETTER_AUTH_SECRET: config.secret, BETTER_AUTH_URL: 'https://video.example.test', NODE_ENV: 'production' }).secure, true);
  assert.deepEqual(readAuthConfig({ BETTER_AUTH_SECRET: config.secret, BETTER_AUTH_URL: 'https://video.example.test', VERCEL_URL: 'namaste-video-preview.vercel.app', NODE_ENV: 'production' }).origins, ['https://video.example.test', 'https://namaste-video-preview.vercel.app']);
});

test('provisioning is idempotent, does not log in, and links only the actual stored account', async () => {
  const { db } = await dependencies();
  const first = await provisionUser(db, client, config, account);
  const second = await provisionUser(db, client, config, { ...account, email: ' TESTER@example.test ' });
  assert.equal(first.userId, second.userId);
  assert.equal(await db.collection('user').countDocuments({ email: account.email }), 1);
  assert.equal(await db.collection('session').countDocuments(), 0);
  assert.equal(typeof (await db.collection('user').findOne({ email: account.email }))?._id, 'string');
  assert.ok((await db.collection('user').indexes()).some(index => index.unique && index.key.email === 1));
  const stored = await db.collection('user').findOne({ email: account.email });
  await assert.rejects(db.collection('user').insertOne({ ...stored, _id: 'another-string-user-id' } as never), (error: unknown) => (error as { code?: number }).code === 11000);
  await setupAuth(db, client, config);
});

test('public auth engine rejects signup, even through its native handler', async () => {
  const { auth } = await dependencies();
  const response = await auth.handler(new Request(`${config.origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: config.origin },
    body: JSON.stringify({ ...account, email: 'intruder@example.test' }),
  }));
  assert.notEqual(response.status, 200);
});

test('sign-in/session/sign-out uses HttpOnly cookies and returns only the safe session view', async () => {
  assert.equal((await call('read')).status, 401);
  const login = await call('sign-in', { email: account.email, password: account.password });
  assert.equal(login.status, 200, await login.clone().text());
  assert.match(login.headers.get('set-cookie') ?? '', /httponly/i);
  assert.match(login.headers.get('set-cookie') ?? '', /samesite=lax/i);
  assert.equal(login.headers.get('cache-control'), 'private, no-store');
  const view = await login.json();
  assert.deepEqual(Object.keys(view.data).sort(), ['capabilities', 'expiresAt', 'user', 'workspaceId']);
  assert.deepEqual(Object.keys(view.data.user).sort(), ['email', 'id', 'name']);
  assert.equal(view.data.workspaceId, view.data.user.id);
  assert.equal(view.data.capabilities.generation, false);
  assert.equal((await call('read', {}, cookies(login))).status, 200);
  const logout = await call('sign-out', {}, cookies(login));
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie') ?? '', /max-age=0/i);
  assert.equal((await call('read', {}, cookies(login))).status, 401);
  assert.equal((await call('sign-out')).status, 204);
});

test('unknown user and bad password have the same generic error', async () => {
  const a = await call('sign-in', { email: account.email, password: 'wrong' });
  const b = await call('sign-in', { email: 'unknown@example.test', password: 'wrong' });
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.deepEqual((await a.json()).error, (await b.json()).error);
});

test('missing/cross-site origin, extra fields, malformed and oversized bodies are rejected', async () => {
  for (const origin of [null, 'https://attacker.example.test']) assert.equal((await call('sign-in', account, '', origin)).status, 403);
  assert.equal((await call('sign-in', { email: account.email, password: account.password, ownerId: 'forged' })).status, 422);
  const malformed = new Request(`${config.origin}/api/session/sign-in`, { method: 'POST', headers: { Origin: config.origin, 'Content-Type': 'application/json' }, body: '{' });
  assert.equal((await handleSession(malformed, 'sign-in', dependencies)).status, 400);
  assert.equal((await call('sign-in', { email: account.email, password: 'x'.repeat(270000) })).status, 413);
});

test('email throttling persists across engine instances; hashed keys do not store raw email/IP', async () => {
  const input = { email: 'limited@example.test', password: 'wrong' };
  for (let i = 0; i < 5; i++) assert.equal((await call('sign-in', input)).status, 401);
  const { db } = await dependencies();
  const response = await handleSession(request('sign-in', input), 'sign-in', async () => ({ db, config, auth: createAuth(db, client, config) }));
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get('retry-after')) > 0);
  assert.equal(JSON.stringify(await db.collection('rateLimitBuckets').find().toArray()).includes(input.email), false);
});

test('disabled access is checked on existing sessions and operator disable revokes them', async () => {
  const { db } = await dependencies();
  const login = await call('sign-in', { email: account.email, password: account.password });
  assert.equal(login.status, 200);
  await db.collection('internalAccess').updateOne({ normalizedEmail: account.email }, { $set: { enabled: false } });
  assert.equal((await call('read', {}, cookies(login))).status, 403);
  const denied = await call('sign-in', { email: account.email, password: account.password });
  assert.equal(denied.status, 401, await denied.clone().text());
  await disableUser(db, account.email);
  assert.equal((await call('read', {}, cookies(login))).status, 401);
  await assert.rejects(provisionUser(db, client, config, account));
  // Restore this disposable fixture only, so independent subsequent checks can use it.
  await db.collection('internalAccess').updateOne({ normalizedEmail: account.email }, { $set: { enabled: true, provisioningState: 'active' } });
});

test('expired and tampered cookies are denied; seven-day absolute expiry is not renewed', async () => {
  const { db } = await dependencies();
  const login = await call('sign-in', { email: account.email, password: account.password });
  assert.equal(login.status, 200);
  const userId = (await login.json()).data.user.id;
  const session = await db.collection('session').findOne({ userId });
  assert.ok(session);
  assert.ok(session.expiresAt.getTime() - session.createdAt.getTime() <= 7 * 86400_000 + 1000);
  await db.collection('session').updateMany({ userId }, { $set: { expiresAt: new Date(0) } });
  assert.equal((await call('read', {}, cookies(login))).status, 401);
  assert.equal((await call('read', {}, 'better-auth.session_token=forged')).status, 401);
});

test('production cookie has Secure attribute', async () => {
  const { db } = await dependencies();
  const secure = { ...config, origin: 'https://video.example.test', secure: true };
  const response = await handleSession(new Request(`${secure.origin}/api/session/sign-in`, {
    method: 'POST', headers: { Origin: secure.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: account.password }),
  }), 'sign-in', async () => ({ db, config: secure, auth: createAuth(db, client, secure) }));
  assert.equal(response.status, 200, await response.clone().text());
  assert.match(response.headers.get('set-cookie') ?? '', /; secure/i);
});

test('runtime sign-in does not request schema/index administration', async () => {
  const commands: string[] = [];
  const observe = (event: { commandName: string }) => commands.push(event.commandName);
  client.on('commandStarted', observe);
  try {
    assert.equal((await call('sign-in', { email: account.email, password: account.password })).status, 200);
    assert.equal(commands.some(command => ['create', 'createIndexes', 'collMod', 'drop'].includes(command)), false);
  } finally { client.off('commandStarted', observe); }
});

test('IP throttling spans emails and untrusted forwarded headers cannot evade it', async () => {
  const db = client.db('namastevideo_auth_limits');
  await setupDatabase(db);
  await setupProjects(db);
  await setupAuth(db, client, config);
  for (let i = 0; i < 30; i++) await reserveLogin(db, config, `person${i}@example.test`, new Headers({ 'x-forwarded-for': `192.0.2.${i}` }));
  await assert.rejects(reserveLogin(db, config, 'another@example.test', new Headers({ 'x-forwarded-for': '198.51.100.1' })), LoginLimited);
  assert.equal(await db.collection('rateLimitBuckets').countDocuments({ action: 'auth-login-ip' }), 1);
});

test('missing operator setup fails closed without creating an unvalidated allowlist', async () => {
  const db = client.db('namastevideo_auth_unconfigured');
  await assert.rejects(setupAuth(db, client, config));
  await assert.rejects(provisionUser(db, client, config, account));
  assert.equal(await db.listCollections().hasNext(), false);
  await setupDatabase(db);
  await setupProjects(db);
  await assert.rejects(assertAuthReady(db));
  await setupAuth(db, client, config);
  await assertAuthReady(db);
});

test('actual Next.js routes allow the full session round trip and expose no native auth endpoints', { timeout: 90_000 }, async () => {
  const port = await new Promise<number>(resolve => {
    const server = createServer(); server.listen(0, '127.0.0.1', () => { const address = server.address(); const value = typeof address === 'object' && address ? address.port : 0; server.close(() => resolve(value)); });
  });
  const origin = `http://127.0.0.1:${port}`;
  web = spawn(process.execPath, [createRequire(import.meta.url).resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, NODE_ENV: 'development', GEMINI_API_KEY: '', GEMINI_MODEL: '', ELEVENLABS_API_KEY: '',
      MONGODB_URI: replica.getUri(), MONGODB_DATABASE: dbName, BETTER_AUTH_SECRET: config.secret, BETTER_AUTH_URL: origin,
      NEXT_TELEMETRY_DISABLED: '1', AUTH_CLIENT_IP_HEADER: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let ready = false;
  web.stdout?.on('data', data => { if (String(data).includes('Ready in')) ready = true; });
  web.stderr?.resume();
  for (let i = 0; i < 120 && !ready && web.exitCode === null; i++) await new Promise(resolve => setTimeout(resolve, 250));
  assert.ok(ready, 'Next.js test server failed to start');
  try {
    const deniedPage = await fetch(`${origin}/projects`, { redirect: 'manual' });
    assert.equal(deniedPage.status, 307);
    assert.match(deniedPage.headers.get('location') ?? '', /^\/sign-in\?/);
    assert.equal((await deniedPage.text()).includes(account.email), false);
    assert.equal((await fetch(`${origin}/sign-in`)).status, 200);
    assert.match(await (await fetch(`${origin}/access-help`)).text(), /Contact your administrator to restore access/);
    assert.equal((await fetch(`${origin}/api/session`)).status, 401);
    assert.equal((await fetch(`${origin}/api/auth/get-session`)).status, 404);
    const login = await fetch(`${origin}/api/session/sign-in`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: account.email, password: account.password }) });
    assert.equal(login.status, 200, await login.clone().text());
    assert.equal((await fetch(`${origin}/api/session`, { headers: { Cookie: cookies(login) } })).status, 200);
    const projectResponse = await fetch(`${origin}/api/projects`, { method: 'POST', headers: { Cookie: cookies(login), Origin: origin, 'Content-Type': 'application/json', 'Idempotency-Key': 'actual-route-test-0001' }, body: JSON.stringify({ title: 'HTTP project' }) });
    assert.equal(projectResponse.status, 201);
    const project = (await projectResponse.json()).data;
    const applyUrl=`${origin}/api/projects/${project.id}/draft/apply`;
    assert.equal((await fetch(applyUrl,{method:'POST'})).status,401);
    assert.equal((await fetch(applyUrl,{method:'POST',headers:{Cookie:cookies(login),Origin:origin,'Content-Type':'application/json','Idempotency-Key':'invalid-apply-test-key'},body:'{}'})).status,422);
    const ideaUrl = `${origin}/api/projects/${project.id}/idea-suggestions`;
    assert.equal((await fetch(ideaUrl)).status, 401);
    assert.equal((await fetch(ideaUrl, { headers: { Cookie: cookies(login) } })).status, 200);
    const noProvider = await fetch(ideaUrl, { method: 'POST', headers: { Cookie: cookies(login), Origin: origin, 'Content-Type': 'application/json', 'Idempotency-Key': 'offline-provider-0001' }, body: JSON.stringify({expectedDraftRevision: 1, prompt: 'Explain binary search'}) });
    assert.equal(noProvider.status, 503);
    assert.equal((await noProvider.json()).error.code, 'AI_NOT_CONFIGURED');
    assert.equal((await fetch(`${origin}/api/voices`)).status, 401);
    assert.equal((await fetch(`${origin}/api/voices`, {headers: {Cookie: cookies(login)}})).status, 200);
    const noVoice = await fetch(`${origin}/api/voices/daniel-test/preview`, {headers: {Cookie: cookies(login)}});
    assert.equal(noVoice.status, 503);
    assert.equal((await noVoice.json()).error.code, 'VOICE_NOT_CONFIGURED');
    const ideaPath = `/projects/${project.id}/idea`;
    const anonymousIdea = await fetch(`${origin}${ideaPath}`, { redirect: 'manual' });
    assert.equal(anonymousIdea.status, 307);
    const ideaPage = await fetch(`${origin}${ideaPath}`, { headers: { Cookie: cookies(login) } });
    assert.equal(ideaPage.status, 200);
    const ideaHtml = await ideaPage.text();
    assert.match(ideaHtml, /<div hidden=""><div class="idea-shell"/);
    assert.match(ideaHtml, /Checking your session/);
    assert.equal(ideaHtml.includes('HTTP project'), false, 'Project data loads only through the owner-scoped API');
    assert.equal((await fetch(`${origin}/projects/not-a-project/idea`, { headers: { Cookie: cookies(login) } })).status, 404);

    for (const suffix of ['storyboards', 'storyboard-requests/latest']) {
      const path = `${origin}/api/projects/${project.id}/${suffix}`;
      assert.equal((await fetch(path)).status, 401);
      const read = await fetch(path, { headers: { Cookie: cookies(login) } });
      assert.equal(read.status, 200);
      assert.deepEqual((await read.json()).data, suffix === 'storyboards' ? [] : null);
    }
    assert.equal((await fetch(`${origin}/api/projects/${project.id}/revisions`,{method:'POST'})).status,401);
    assert.equal((await fetch(`${origin}/api/projects/${project.id}/revisions`,{method:'POST',headers:{Cookie:cookies(login),Origin:origin,'Content-Type':'application/json','Idempotency-Key':'revision-http-test-0001'},body:JSON.stringify({expectedDraftRevision:1})})).status,422);
    const invalidStoryboard = await fetch(`${origin}/api/projects/${project.id}/storyboards`, {method:'POST',headers:{Cookie:cookies(login),Origin:origin,'Content-Type':'application/json','Idempotency-Key':'storyboard-http-test-0001'},body:JSON.stringify({expectedDraftRevision:1})});
    assert.equal(invalidStoryboard.status,422);assert.equal((await invalidStoryboard.json()).error.code,'INVALID_DRAFT');
    assert.equal((await fetch(`${origin}/api/storyboards/stb_00000000000000000000000000000000`,{headers:{Cookie:cookies(login)}})).status,404);
    assert.equal((await fetch(`${origin}/api/projects/${project.id}`, { headers: { Cookie: cookies(login) } })).status, 200);
    assert.equal((await fetch(`${origin}/api/projects?limit=1`, { headers: { Cookie: cookies(login) } })).status, 200);
    assert.equal((await fetch(`${origin}/api/projects/${project.id}`, { method: 'PATCH', headers: { Cookie: cookies(login), Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Updated HTTP project', expectedRevision: 1 }) })).status, 200);
    assert.equal((await fetch(`${origin}/api/projects/${project.id}`, { method: 'DELETE', headers: { Cookie: cookies(login), Origin: origin, 'Content-Type': 'application/json', 'Idempotency-Key': 'actual-route-delete-0001' }, body: JSON.stringify({ expectedRevision: 2, confirm: true }) })).status, 204);
    await checkDrafts((path, method = 'GET', body) => fetch(`${origin}${path}`, {
      method, headers: { Cookie: cookies(login), Origin: origin, 'Content-Type': 'application/json', 'Idempotency-Key': randomBytes(16).toString('hex') },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
    }));
    const storyboardPath=`/projects/${project.id}/storyboard`;
    assert.equal((await fetch(`${origin}${storyboardPath}`,{redirect:'manual'})).status,307);
    const storyboardPage=await fetch(`${origin}${storyboardPath}`,{headers:{Cookie:cookies(login)}});
    assert.equal(storyboardPage.status,200);const storyboardHtml=await storyboardPage.text();
    assert.match(storyboardHtml, /<div hidden=""><div class="idea-shell"/);
    assert.match(storyboardHtml, /Checking your session/);
    assert.equal((await fetch(`${origin}/projects/not-a-project/storyboard`,{headers:{Cookie:cookies(login)}})).status,404);
    const privatePage = await fetch(`${origin}/projects`, { headers: { Cookie: cookies(login) } });
    assert.equal(privatePage.status, 200);
    // Next's development server emits no-cache; force-dynamic production pages use private/no-store.
    assert.match(privatePage.headers.get('cache-control') ?? '', /no-(store|cache)/);
    const privateHtml = await privatePage.text();
    assert.match(privateHtml, /tester@example.test/);
    // Cached HTML must not display the identity before client session validation.
    assert.match(privateHtml, /<div hidden=""><div class="library-shell"/);
    assert.match(privateHtml, /Checking your session/);
    const safeRedirect = await fetch(`${origin}/sign-in?returnTo=https://evil.example`, { headers: { Cookie: cookies(login) }, redirect: 'manual' });
    assert.equal(safeRedirect.headers.get('location'), '/projects');
    await client.db(dbName).collection('internalAccess').updateOne({ normalizedEmail: account.email }, { $set: { enabled: false } });
    const disabledPage = await fetch(`${origin}/projects`, { headers: { Cookie: cookies(login) }, redirect: 'manual' });
    assert.equal(disabledPage.headers.get('location'), '/access-help?state=disabled');
    assert.equal((await disabledPage.text()).includes(account.email), false);
    await client.db(dbName).collection('internalAccess').updateOne({ normalizedEmail: account.email }, { $set: { enabled: true } });
    assert.equal((await fetch(`${origin}/api/session/sign-out`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookies(login) }, body: '{}' })).status, 204);
    assert.equal((await fetch(`${origin}/api/session`, { headers: { Cookie: cookies(login) } })).status, 401);
    const expiredPage = await fetch(`${origin}/projects`, { headers: { Cookie: cookies(login) }, redirect: 'manual' });
    assert.match(expiredPage.headers.get('location') ?? '', /reason=expired/);
  } finally { await stopWeb(); }
});

test('return destinations are limited to implemented private routes', () => {
  for (const value of ['https://evil.example', '//evil.example', '/\\evil.example', '/api/session', '/projects/../api', '%2F%2Fevil.example', ['/projects']]) assert.equal(safeReturnTo(value), '/projects');
});

test('operator recovery changes credentials and revokes existing sessions without enabling disabled users', async () => {
  const { db } = await dependencies();
  const input = { ...account, email: 'recover@example.test' };
  await provisionUser(db, client, config, input);
  const login = await call('sign-in', { email: input.email, password: input.password });
  assert.equal(login.status, 200);
  await recoverPassword(db, client, config, { email: input.email, password: 'Replacement-fixture-password-937!' });
  assert.equal((await call('read', {}, cookies(login))).status, 401);
  assert.equal((await call('sign-in', { email: input.email, password: input.password })).status, 401);
  assert.equal((await call('sign-in', { email: input.email, password: 'Replacement-fixture-password-937!' })).status, 200);
  await disableUser(db, input.email);
  await assert.rejects(recoverPassword(db, client, config, { email: input.email, password: input.password }));
});

test('Better Auth recovery token is consumed once and cannot be replayed', async () => {
  const { db } = await dependencies();
  let token = '';
  const options = authOptions(db, client, config);
  const auth = betterAuth({ ...options, emailAndPassword: { ...options.emailAndPassword, enabled: true,
    revokeSessionsOnPasswordReset: true, sendResetPassword: async value => { token = value.token; },
  } });
  await auth.api.requestPasswordReset({ body: { email: account.email } });
  assert.ok(token);
  await auth.api.resetPassword({ body: { token, newPassword: account.password } });
  await assert.rejects(auth.api.resetPassword({ body: { token, newPassword: account.password } }));
});
