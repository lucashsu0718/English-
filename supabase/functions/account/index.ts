// 註冊和刪除帳號。登入、改密碼、同步都由網頁直接找 Supabase，不經過這裡。
//   POST { do: 'join', email, password } → { code: 'ok' | 'taken' | 'mail' | 'short' | 'long' | 'weak' | 'slow' | 'full' }
//   POST { do: 'leave' }，要帶登入的憑證 → { code: 'ok' | 'login' }，帳號和雲端的資料一起刪掉
//   POST { do: 'check' } → { code: 'ok' }，只看這個函式能不能管理帳號，不會動到任何東西
// 為什麼不用內建的註冊：它要寄確認信，而內建的寄信服務只寄給專案成員。這裡直接開好帳號，不寄信。
const HOST = Deno.env.get('SUPABASE_URL')!;
const KEY: string = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default } catch { return undefined } })() ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const say = (code: string, status = 200) => new Response(JSON.stringify({ code }), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
// 用管理金鑰找 Supabase。新的金鑰（sb_secret_…）只放在 apikey，舊的（eyJ…）兩個地方都要
const admin = (path: string, method = 'GET', body?: unknown, auth?: string) => fetch(HOST + path, {
  method, body: body ? JSON.stringify(body) : undefined,
  headers: { apikey: KEY, 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}) },
});
// 從哪裡連來的：Cloudflare 寫的那個最準，x-forwarded-for 的開頭可以自己亂填
const from = (h: Headers) => h.get('cf-connecting-ip') ?? h.get('x-real-ip') ?? (h.get('x-forwarded-for') ?? '').split(',')[0].trim();
const scramble = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(KEY + s)))].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');

async function join(req: Request, { email, password }: { email?: unknown; password?: unknown }) {
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say('mail', 400);
  if (typeof password !== 'string' || [...password].length < 8) return say('short', 400);
  if (new TextEncoder().encode(password).length > 72) return say('long', 400);
  const gate = await admin('/rest/v1/rpc/join_gate', 'POST', { who: await scramble(from(req.headers)) }), pass = await gate.json();
  if (!gate.ok) throw Error('join_gate ' + JSON.stringify(pass));
  if (pass !== 'ok') return say(pass, pass === 'full' ? 503 : 429);
  const r = await admin('/auth/v1/admin/users', 'POST', { email, password, email_confirm: true }); if (r.ok) { await r.body?.cancel(); return say('ok') }
  const e = await r.json().catch(() => ({})), code = e.error_code ?? e.code;
  if (code === 'email_exists' || code === 'user_already_exists') return say('taken', 409);
  if (code === 'weak_password') return say('weak', 400);
  if (code === 'validation_failed' || code === 'email_address_invalid') return say('mail', 400);
  throw Error(`admin/users ${r.status} ${JSON.stringify(e)}`);
}
async function leave(req: Request) {
  const auth = req.headers.get('authorization') ?? ''; if (!/^Bearer eyJ/.test(auth)) return say('login', 401);
  const who = await admin('/auth/v1/user', 'GET', undefined, auth), me = await who.json().catch(() => null); if (!who.ok || !me?.id) return say('login', 401);
  const r = await admin(`/auth/v1/admin/users/${me.id}`, 'DELETE'); if (!r.ok && r.status !== 404) throw Error(`delete ${r.status} ${await r.text()}`);
  await r.body?.cancel(); return say('ok');
}
async function check() {
  const a = await admin('/auth/v1/admin/users?per_page=1'), b = await admin('/rest/v1/', 'GET'); await a.body?.cancel(); await b.body?.cancel();
  if (!a.ok || !b.ok) throw Error(`check ${a.status} ${b.status}`); return say('ok');
}
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return say('method', 405);
  let b; try { b = await req.json() } catch { return say('bad', 400) }
  try { return b?.do === 'join' ? await join(req, b) : b?.do === 'leave' ? await leave(req) : b?.do === 'check' ? await check() : say('bad', 400) }
  catch (e) { console.error(String(e)); return say('oops', 500) }
});
