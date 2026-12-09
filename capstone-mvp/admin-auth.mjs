import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export const listenHost = process.env.CAPSTONE_HOST || '127.0.0.1';
const isLocal = ['127.0.0.1','localhost','::1'].includes(listenHost);
const generated = isLocal && !process.env.CAPSTONE_ADMIN_PASSWORD ? randomBytes(12).toString('base64url') : null;
const password = process.env.CAPSTONE_ADMIN_PASSWORD || generated;
const sessions = new Map();
const failures = new Map();
const cookie = 'capstone_admin_session';
const lifetime = 2*60*60;
const digest = text => createHash('sha256').update(text).digest();
const token = req => (req.headers.cookie ?? '').split(';').map(value=>value.trim())
  .find(value=>value.startsWith(cookie+'='))?.slice(cookie.length+1);
const setCookie = (value,maxAge) => cookie+'='+value+'; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(isLocal?'':'; Secure');

export function announceAdmin() {
  if (generated) console.log('本次启动的本地管理员密码：'+generated);
  if (!password) console.warn('管理员登录未启用，请在服务设置中填写 CAPSTONE_ADMIN_PASSWORD。');
}
export function isAdmin(req) {
  const bearer = process.env.CAPSTONE_ADMIN_TOKEN;
  if (bearer && timingSafeEqual(digest(req.headers.authorization ?? ''),digest('Bearer '+bearer))) return true;
  const key = token(req);
  const expires = sessions.get(key) ?? 0;
  if (expires > Date.now()) return true;
  sessions.delete(key);
  return false;
}

export function login(req,value) {
  if (!password) return { status:503, error:'本服务尚未设置管理员密码。' };
  const now = Date.now();
  const ip = req.socket.remoteAddress;
  for (const [key,entry] of failures) if (entry.until<=now) failures.delete(key);
  const previous = failures.get(ip);
  if (previous?.count>=8) return { status:429, error:'尝试次数过多，请一分钟后再试。' };
  if (typeof value!=='string' || !timingSafeEqual(digest(value),digest(password))) {
    failures.set(ip,{count:(previous?.count ?? 0)+1,until:previous?.until ?? now+60000});
    return { status:401, error:'密码不正确。' };
  }
  failures.delete(ip);
  for (const [key,expiry] of sessions) if (expiry<=now) sessions.delete(key);
  if (sessions.size>=64) sessions.delete(sessions.keys().next().value);
  const key = randomBytes(32).toString('base64url');
  sessions.set(key,now+lifetime*1000);
  return { status:200, cookie:setCookie(key,lifetime) };
}

export function logout(req) {
  sessions.delete(token(req));
  return setCookie('',0);
}
