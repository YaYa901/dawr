import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadEnvFile } from './src/env.js';
import * as store from './src/db.js';
import { hashPassword, verifyPassword, newToken, parseCookies, sessionCookie, clearCookie, validateSignup } from './src/auth.js';
import { landingPage, authPage, dashboardPage, newFamilyPage, familyPage, sharePage, privacyPage, notFoundPage } from './src/views.js';

loadEnvFile();

const here = dirname(fileURLToPath(import.meta.url));
const SECURE_COOKIES = process.env.NODE_ENV === 'production';
const CAIRO = 'Africa/Cairo';

export function todayInCairo(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function limiter({ limit = 60, windowMs = 60_000 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const stamp = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || stamp - bucket.start > windowMs) {
      buckets.set(key, { start: stamp, count: 1 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      if (req.path.startsWith('/api/')) return res.status(429).json({ ok: false, error: 'rate_limited', message: 'حاول تاني بعد شوية.' });
      return res.status(429).type('text').send('حاول تاني بعد شوية.');
    }
    next();
  };
}

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

export function validateFamilyInput(payload, today = todayInCairo()) {
  const errors = [];
  const name = clean(payload?.name);
  const patientName = clean(payload?.patientName);
  const place = clean(payload?.place).slice(0, 120);
  const startsOn = String(payload?.startsOn ?? today);
  const endsOn = String(payload?.endsOn ?? '');
  if (name.length < 2) errors.push('اكتب اسم العيلة أو السجل.');
  if (name.length > 80) errors.push('الاسم طويل أوي.');
  if (patientName.length < 2) errors.push('اكتب اسم الوالد أو الوالدة.');
  if (patientName.length > 60) errors.push('اسم الوالد طويل أوي.');
  if (!isDate(startsOn)) errors.push('تاريخ البداية مش صح.');
  if (!isDate(endsOn)) errors.push('تاريخ النهاية مش صح.');
  if (isDate(startsOn) && isDate(endsOn)) {
    if (endsOn < startsOn) errors.push('تاريخ النهاية قبل البداية.');
    const span = (store.toDate(endsOn) - store.toDate(startsOn)) / 86400000;
    if (span > 90) errors.push('المدة أطول من ٩٠ يوم. اعمل سجل جديد للفترة اللي بعدها.');
  }
  const membersInput = Array.isArray(payload?.members) ? payload.members : [];
  if (membersInput.length < 2) errors.push('لازم أخين على الأقل.');
  if (membersInput.length > 12) errors.push('١٢ واحد كتير على سجل واحد.');
  const members = membersInput.map((member, index) => {
    const memberName = clean(member?.name);
    if (memberName.length < 2) errors.push(`اسم الأخ رقم ${index + 1} مش مكتوب.`);
    if (memberName.length > 60) errors.push(`اسم "${memberName.slice(0, 20)}…" طويل.`);
    const offDays = Array.isArray(member?.offDays)
      ? [...new Set(member.offDays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
      : [];
    return { name: memberName, offDays };
  });
  return { errors, value: { name, patientName, place, startsOn, endsOn, members } };
}

export function createApp({ db, secureCookies = SECURE_COOKIES, clock = () => new Date() } = {}) {
  const app = express();
  const today = () => todayInCairo(clock());
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(express.static(join(here, 'public'), { maxAge: '1h', index: false }));

  app.use((req, res, next) => {
    const cookies = parseCookies(req.headers.cookie || '');
    let csrf = cookies.ct;
    if (!csrf || !/^[a-f0-9]{32,64}$/.test(csrf)) {
      csrf = randomBytes(24).toString('hex');
      const flags = ['Path=/', 'SameSite=Lax', 'Max-Age=2592000'];
      if (secureCookies) flags.push('Secure');
      res.append('Set-Cookie', `ct=${csrf}; ${flags.join('; ')}`);
    }
    req.csrf = csrf;
    next();
  });
  app.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const sent = req.get('x-csrf') || req.body?._csrf || '';
      if (String(sent) !== req.csrf) return res.status(403).json({ ok: false, error: 'csrf', message: 'الصفحة قديمة، حدّثها وحاول تاني.' });
    }
    next();
  });
  app.use(async (req, res, next) => {
    try {
      req.user = await store.findSessionUser(db, parseCookies(req.headers.cookie || '').sid);
      next();
    } catch (error) {
      next(error);
    }
  });

  const requireUser = (req, res, next) => (req.user ? next() : res.redirect('/login'));
  const authLimiter = limiter({ limit: 20, windowMs: 10 * 60_000 });
  const writeLimiter = limiter({ limit: 120, windowMs: 60_000 });

  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/', (req, res) => res.type('html').send(landingPage({ user: req.user, csrf: req.csrf })));
  app.get('/privacy', (req, res) => res.type('html').send(privacyPage({ user: req.user })));

  app.get('/signup', (req, res) => {
    if (req.user) return res.redirect('/app');
    res.type('html').send(authPage({ mode: 'signup', csrf: req.csrf, errors: [], value: {} }));
  });
  app.post('/signup', authLimiter, async (req, res, next) => {
    try {
      const { errors, value } = validateSignup(req.body);
      if (errors.length) return res.status(400).type('html').send(authPage({ mode: 'signup', csrf: req.csrf, errors, value: req.body }));
      if (await store.findUserByEmail(db, value.email)) {
        return res.status(400).type('html').send(authPage({ mode: 'signup', csrf: req.csrf, errors: ['البريد ده مسجّل بالفعل. جرّب تدخل.'], value: req.body }));
      }
      const user = await store.createUser(db, { name: value.name, email: value.email, passwordHash: hashPassword(value.password) });
      const token = newToken();
      await store.createSession(db, user.id, token);
      res.append('Set-Cookie', sessionCookie(token, { secure: secureCookies }));
      res.redirect('/app');
    } catch (error) {
      next(error);
    }
  });

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect('/app');
    res.type('html').send(authPage({ mode: 'login', csrf: req.csrf, errors: [], value: {} }));
  });
  app.post('/login', authLimiter, async (req, res, next) => {
    try {
      const email = clean(req.body?.email).toLowerCase();
      const password = String(req.body?.password ?? '');
      const user = await store.findUserByEmail(db, email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(400).type('html').send(authPage({ mode: 'login', csrf: req.csrf, errors: ['البريد أو كلمة المرور مش مطابقين.'], value: { email } }));
      }
      const token = newToken();
      await store.createSession(db, user.id, token);
      res.append('Set-Cookie', sessionCookie(token, { secure: secureCookies }));
      res.redirect('/app');
    } catch (error) {
      next(error);
    }
  });

  app.post('/logout', async (req, res, next) => {
    try {
      await store.deleteSession(db, parseCookies(req.headers.cookie || '').sid);
      res.append('Set-Cookie', clearCookie());
      res.redirect('/');
    } catch (error) {
      next(error);
    }
  });

  app.get('/app', requireUser, async (req, res, next) => {
    try {
      const families = await store.listFamilies(db, req.user.id);
      res.type('html').send(dashboardPage({ user: req.user, families }));
    } catch (error) {
      next(error);
    }
  });

  app.get('/app/new', requireUser, (req, res) => {
    res.type('html').send(newFamilyPage({ user: req.user, csrf: req.csrf, today: today() }));
  });

  app.post('/api/families', requireUser, writeLimiter, async (req, res, next) => {
    try {
      const { errors, value } = validateFamilyInput(req.body, today());
      if (errors.length) return res.status(400).json({ ok: false, error: 'validation', errors });
      const family = await store.createFamily(db, req.user.id, value);
      res.status(201).json({ ok: true, familyId: family.id, url: `/app/f/${family.id}` });
    } catch (error) {
      next(error);
    }
  });

  const loadFamily = async (req, res, next) => {
    try {
      const family = await store.findFamilyForUser(db, Number(req.params.id), req.user.id);
      if (!family) return res.status(404).type('html').send(notFoundPage({ user: req.user }));
      req.family = family;
      next();
    } catch (error) {
      next(error);
    }
  };

  const loadBoard = async (family, todayDate) => {
    const [members, turns, visits, acks] = await Promise.all([
      store.listMembers(db, family.id),
      store.listTurns(db, family.id),
      store.listVisits(db, family.id),
      store.listAcks(db, family.id),
    ]);
    const plan = store.planTurns({ family, members, turns, today: todayDate });
    return { members, turns, visits, acks, plan };
  };

  app.get('/app/f/:id', requireUser, loadFamily, async (req, res, next) => {
    try {
      const todayDate = today();
      const board = await loadBoard(req.family, todayDate);
      res.type('html').send(familyPage({
        user: req.user,
        csrf: req.csrf,
        family: req.family,
        today: todayDate,
        ...board,
        shareUrl: req.family.share_token ? `/s/${req.family.share_token}` : null,
      }));
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/days/:day/skip', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const day = String(req.params.day);
      const memberId = Number(req.body?.memberId);
      if (!isDate(day)) return res.status(400).json({ ok: false, error: 'validation', errors: ['اليوم مش صح.'] });
      const members = await store.listMembers(db, req.family.id);
      if (!members.some((member) => Number(member.id) === memberId)) return res.status(400).json({ ok: false, error: 'validation', errors: ['اختار مين مش قادر.'] });
      await store.setTurn(db, req.family.id, day, memberId, 'skipped', clean(req.body?.note).slice(0, 200));
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/days/:day/done', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const day = String(req.params.day);
      const memberId = Number(req.body?.memberId);
      if (!isDate(day)) return res.status(400).json({ ok: false, error: 'validation', errors: ['اليوم مش صح.'] });
      const members = await store.listMembers(db, req.family.id);
      if (!members.some((member) => Number(member.id) === memberId)) return res.status(400).json({ ok: false, error: 'validation', errors: ['اختار مين راح.'] });
      await store.setTurn(db, req.family.id, day, memberId, 'done', clean(req.body?.note).slice(0, 200));
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/visits', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const members = await store.listMembers(db, req.family.id);
      const memberId = Number(req.body?.memberId);
      const day = String(req.body?.day ?? today());
      const summary = clean(req.body?.summary).slice(0, 300);
      if (!members.some((member) => Number(member.id) === memberId)) return res.status(400).json({ ok: false, error: 'validation', errors: ['اختار مين زار.'] });
      if (!isDate(day)) return res.status(400).json({ ok: false, error: 'validation', errors: ['التاريخ مش صح.'] });
      if (summary.length < 3) return res.status(400).json({ ok: false, error: 'validation', errors: ['اكتب إيه اللي حصل في الزيارة.'] });
      await store.addVisit(db, req.family.id, { memberId, day, summary });
      await store.setTurn(db, req.family.id, day, memberId, 'done', summary.slice(0, 120));
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/members', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const name = clean(req.body?.name);
      if (name.length < 2 || name.length > 60) return res.status(400).json({ ok: false, error: 'validation', errors: ['اكتب اسم الأخ.'] });
      const members = await store.listMembers(db, req.family.id);
      if (members.length >= 12) return res.status(400).json({ ok: false, error: 'validation', errors: ['١٢ واحد كتير على سجل واحد.'] });
      const id = await store.addMember(db, req.family.id, { name, offDays: [] });
      res.status(201).json({ ok: true, memberId: id });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/members/:memberId/days', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const members = await store.listMembers(db, req.family.id);
      const memberId = Number(req.params.memberId);
      if (!members.some((member) => Number(member.id) === memberId)) return res.status(404).json({ ok: false, error: 'not_found' });
      const offDays = Array.isArray(req.body?.offDays) ? [...new Set(req.body.offDays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))] : [];
      await store.updateMemberDays(db, req.family.id, memberId, offDays);
      res.json({ ok: true, offDays });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/members/:memberId/delete', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const members = await store.listMembers(db, req.family.id);
      if (members.length <= 2) return res.status(400).json({ ok: false, error: 'validation', errors: ['لازم يفضل أخين على الأقل.'] });
      const ok = await store.deleteMember(db, req.family.id, Number(req.params.memberId));
      if (!ok) return res.status(400).json({ ok: false, error: 'in_use', message: 'الأخ ده ليه زيارات مسجّلة. امسحها الأول.' });
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/families/:id/share', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      const token = await store.ensureShareToken(db, req.family.id);
      res.json({ ok: true, url: `/s/${token}` });
    } catch (error) {
      next(error);
    }
  });

  app.post('/app/f/:id/delete', requireUser, loadFamily, writeLimiter, async (req, res, next) => {
    try {
      await store.deleteFamily(db, req.family.id);
      res.redirect('/app');
    } catch (error) {
      next(error);
    }
  });

  app.get('/s/:token', async (req, res, next) => {
    try {
      const token = String(req.params.token ?? '');
      if (!/^[a-f0-9]{64}$/.test(token)) return res.status(404).type('html').send(notFoundPage({ user: req.user }));
      const family = await store.findFamilyByToken(db, token);
      if (!family) return res.status(404).type('html').send(notFoundPage({ user: req.user }));
      const todayDate = today();
      const board = await loadBoard(family, todayDate);
      res.type('html').send(sharePage({
        family,
        csrf: req.csrf,
        token,
        today: todayDate,
        ...board,
        message: req.query.done === '1' ? 'تم التسجيل. شكرًا.' : null,
      }));
    } catch (error) {
      next(error);
    }
  });

  const loadSharedFamily = async (req, res, next) => {
    try {
      const family = await store.findFamilyByToken(db, String(req.params.token ?? ''));
      if (!family) return res.status(404).json({ ok: false, error: 'not_found' });
      req.family = family;
      next();
    } catch (error) {
      next(error);
    }
  };

  app.post('/s/:token/skip', writeLimiter, loadSharedFamily, async (req, res, next) => {
    try {
      const members = await store.listMembers(db, req.family.id);
      const memberId = Number(req.body?.memberId);
      const day = String(req.body?.day ?? today());
      if (!members.some((member) => Number(member.id) === memberId) || !isDate(day)) return res.status(400).json({ ok: false, error: 'validation' });
      await store.setTurn(db, req.family.id, day, memberId, 'skipped', clean(req.body?.note).slice(0, 200) || 'مش قادر');
      res.redirect(`/s/${req.family.share_token}?done=1`);
    } catch (error) {
      next(error);
    }
  });

  app.post('/s/:token/visit', writeLimiter, loadSharedFamily, async (req, res, next) => {
    try {
      const members = await store.listMembers(db, req.family.id);
      const memberId = Number(req.body?.memberId);
      const day = String(req.body?.day ?? today());
      const summary = clean(req.body?.summary).slice(0, 300);
      if (!members.some((member) => Number(member.id) === memberId) || !isDate(day) || summary.length < 3) return res.status(400).json({ ok: false, error: 'validation' });
      await store.addVisit(db, req.family.id, { memberId, day, summary });
      await store.setTurn(db, req.family.id, day, memberId, 'done', summary.slice(0, 120));
      res.redirect(`/s/${req.family.share_token}?done=1`);
    } catch (error) {
      next(error);
    }
  });

  app.post('/s/:token/ack', writeLimiter, loadSharedFamily, async (req, res, next) => {
    try {
      const members = await store.listMembers(db, req.family.id);
      const memberId = Number(req.body?.memberId);
      const visitId = Number(req.body?.visitId);
      const visits = await store.listVisits(db, req.family.id);
      const visit = visits.find((row) => Number(row.id) === visitId);
      if (!members.some((member) => Number(member.id) === memberId) || !visit) return res.status(400).json({ ok: false, error: 'validation' });
      if (Number(visit.member_id) === memberId) return res.status(400).json({ ok: false, error: 'self_ack', message: 'مينفعش تقرّ على زيارتك.' });
      await store.addAck(db, req.family.id, visitId, memberId);
      res.redirect(`/s/${req.family.share_token}?done=1`);
    } catch (error) {
      next(error);
    }
  });

  app.use((req, res) => {
    res.status(404).type('html').send(notFoundPage({ user: req.user }));
  });
  app.use((error, req, res, next) => {
    console.error('[dawr]', error?.message);
    if (res.headersSent) return next(error);
    res.status(500).json({ ok: false, error: 'server_error', message: 'حصلت مشكلة عندنا. جرّب تاني.' });
  });

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = await store.openDb({ url: process.env.DATABASE_URL || 'file:./data/dawr.db', authToken: process.env.DATABASE_AUTH_TOKEN });
  const app = createApp({ db });
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`dawr on :${port}`));
}
