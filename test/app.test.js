import test from 'node:test';
import assert from 'node:assert/strict';
import { planTurns, daysBetween, weekdayOf, toDate } from '../src/db.js';
import { validateFamilyInput, todayInCairo } from '../server.js';
import { startServer, Client, sampleFamily } from './helpers.js';

const family = { starts_on: '2026-12-26', ends_on: '2027-01-08' };
const members = [
  { id: 1, name: 'منى', position: 1, off_days: '' },
  { id: 2, name: 'أحمد', position: 2, off_days: '' },
  { id: 3, name: 'هدى', position: 3, off_days: '' },
];

test('أيام الفترة بتتحسب صح', () => {
  assert.equal(daysBetween('2026-12-30', '2027-01-02').length, 4);
  assert.deepEqual(daysBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(weekdayOf('2026-12-26'), 6);
  assert.equal(toDate('2026-12-26').getUTCDate(), 26);
});

test('الأيام بتتوزّع بالتساوي على الأخوات', () => {
  const plan = planTurns({ family, members, turns: [], today: '2026-12-26' });
  assert.equal(plan.days.length, 14);
  const counts = plan.load.map((row) => row.days);
  assert.deepEqual(counts, [5, 5, 4]);
  assert.equal(counts.reduce((sum, value) => sum + value, 0), 14);
  assert.equal(plan.days[0].memberId, 1);
  assert.equal(plan.days[1].memberId, 2);
  assert.equal(plan.days[2].memberId, 3);
});

test('الاعتذار بيحوّل اليوم لأقل واحد مشغول والباقي بيتوزّع من جديد', () => {
  const turns = [{ day: '2026-12-26', member_id: 1, status: 'skipped', note: 'مسافر' }];
  const plan = planTurns({ family, members, turns, today: '2026-12-26' });
  const today = plan.days.find((item) => item.day === '2026-12-26');
  assert.notEqual(today.memberId, 1);
  assert.equal(today.replaced, 'منى');
  const counts = plan.load.map((row) => row.days);
  assert.equal(counts.reduce((sum, value) => sum + value, 0), 14);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
  assert.equal(plan.load.find((row) => row.memberId === 1).declined, 1);
});

test('اليوم اللي اتعمل بيفضل لصاحبه ومش بيتغيّر', () => {
  const turns = [{ day: '2026-12-26', member_id: 3, status: 'done', note: 'الدوا اتاخد' }];
  const plan = planTurns({ family, members, turns, today: '2026-12-26' });
  const today = plan.days.find((item) => item.day === '2026-12-26');
  assert.equal(today.memberId, 3);
  assert.equal(today.status, 'done');
  assert.equal(plan.todayTurn.memberId, 3);
});

test('الأيام اللي واحد مش متاح فيها بتتخطاه', () => {
  const withOff = [{ ...members[0], off_days: '0' }, members[1], members[2]];
  const plan = planTurns({ family, members: withOff, turns: [], today: '2026-12-26' });
  const sundays = plan.days.filter((item) => weekdayOf(item.day) === 0);
  assert.ok(sundays.length >= 2);
  assert.ok(sundays.every((item) => item.memberId !== 1), 'منى مش بتاخد الأحد');
  assert.equal(plan.load.reduce((sum, row) => sum + row.days, 0), 14);
});

test('لو الكل مش متاح في يوم، اليوم بيتوزّع برضه', () => {
  const allOff = members.map((member) => ({ ...member, off_days: '6' }));
  const plan = planTurns({ family, members: allOff, turns: [], today: '2026-12-26' });
  assert.equal(plan.days.filter((item) => !item.memberId).length, 0);
});

test('الخطة بتبدأ من النهارده لو الفترة بدأت قبل كده', () => {
  const plan = planTurns({ family: { starts_on: '2026-12-01', ends_on: '2026-12-31' }, members, turns: [], today: '2026-12-26' });
  assert.equal(plan.days[0].day, '2026-12-26');
  assert.equal(plan.days.length, 6);
});

test('التحقق بيرفض المدخلات الناقصة والمدة الطويلة', () => {
  const bad = validateFamilyInput({ name: 'خ', patientName: 'ز', startsOn: '2026-12-26', endsOn: '2026-12-20', members: [{ name: 'أ' }] }, '2026-12-26');
  assert.ok(bad.errors.length >= 4);
  const good = validateFamilyInput(sampleFamily, '2026-12-26');
  assert.deepEqual(good.errors, []);
  const long = validateFamilyInput({ ...sampleFamily, endsOn: '2027-06-01' }, '2026-12-26');
  assert.ok(long.errors.some((error) => error.includes('٩٠')));
});

test('تاريخ النهارده بيتحسب بتوقيت القاهرة', () => {
  assert.equal(todayInCairo(new Date('2026-12-26T21:30:00Z')), '2026-12-26');
  assert.equal(todayInCairo(new Date('2026-12-26T22:30:00Z')), '2026-12-27');
});

test('الصفحات العامة والزائر', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  const landing = await client.request('/');
  assert.equal(landing.status, 200);
  assert.match(landing.text, /مين رايح النهارده/);
  assert.equal((await client.request('/privacy')).status, 200);
  assert.equal((await client.request('/healthz')).status, 200);
  const guest = await client.request('/app');
  assert.equal(guest.status, 302);
  assert.equal((await client.request('/nope')).status, 404);
});

test('من التسجيل للسجل: الأدوار بتظهر ودور النهارده بيتحدد', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const created = await client.createFamily(sampleFamily);
  assert.equal(created.status, 201);
  const { familyId, url } = JSON.parse(created.text);
  assert.equal(url, `/app/f/${familyId}`);

  const page = await client.request(url);
  assert.equal(page.status, 200);
  assert.match(page.text, /الحاجة زينب/);
  assert.match(page.text, /دور النهارده/);
  assert.match(page.text, /منى/);
});

test('الاعتذار من الصفحة بيغيّر الدور', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const { familyId } = JSON.parse((await client.createFamily(sampleFamily)).text);
  const membersRows = await server.db.execute({ sql: 'SELECT id, name FROM members ORDER BY position' });
  const mona = membersRows.rows[0].id;
  const skipped = await client.request(`/api/families/${familyId}/days/2026-12-26/skip`, { method: 'POST', headers: { 'x-csrf': client.csrf }, body: { memberId: mona, note: 'مسافرة' } });
  assert.equal(skipped.status, 200);
  const page = await client.request(`/app/f/${familyId}`);
  assert.match(page.text, /بدل منى/);
  const rows = await server.db.execute({ sql: 'SELECT member_id, status FROM turns WHERE day = ?', args: ['2026-12-26'] });
  assert.equal(rows.rows[0].status, 'skipped');
});

test('تسجيل زيارة بيعلّم اليوم كتم وبيسجل الملخص', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const { familyId } = JSON.parse((await client.createFamily(sampleFamily)).text);
  const membersRows = await server.db.execute({ sql: 'SELECT id FROM members ORDER BY position' });
  const memberId = membersRows.rows[1].id;
  const visit = await client.request(`/api/families/${familyId}/visits`, {
    method: 'POST',
    headers: { 'x-csrf': client.csrf },
    body: { memberId, day: '2026-12-26', summary: 'الدوا اتاخد والضغط ١٢٠/٨٠' },
  });
  assert.equal(visit.status, 201);
  const page = await client.request(`/app/f/${familyId}`);
  assert.match(page.text, /الضغط ١٢٠\/٨٠/);
  const rows = await server.db.execute({ sql: 'SELECT status, member_id FROM turns WHERE day = ?', args: ['2026-12-26'] });
  assert.equal(rows.rows[0].status, 'done');
  assert.equal(Number(rows.rows[0].member_id), Number(memberId));
});

test('لينك العيلة: قراءة وتسجيل من غير حساب، والإقرار بيتسجل', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const owner = new Client(server.base);
  await owner.signup();
  const { familyId } = JSON.parse((await owner.createFamily(sampleFamily)).text);
  const shared = await owner.request(`/api/families/${familyId}/share`, { method: 'POST', headers: { 'x-csrf': owner.csrf } });
  const { url } = JSON.parse(shared.text);
  assert.match(url, /^\/s\/[a-f0-9]{64}$/);

  const guest = new Client(server.base);
  const page = await guest.request(url);
  assert.equal(page.status, 200);
  assert.match(page.text, /لينك العيلة/);
  assert.ok(!page.text.includes('/delete'), 'صفحة المشاركة ما فيهاش حذف');

  const membersRows = await server.db.execute({ sql: 'SELECT id FROM members ORDER BY position' });
  const visit = await guest.request(`${url}/visit`, { method: 'POST', form: true, body: { _csrf: guest.csrf, memberId: membersRows.rows[0].id, day: '2026-12-26', summary: 'زيارة سريعة' } });
  assert.equal(visit.status, 302);
  const visitRows = await server.db.execute({ sql: 'SELECT id FROM visits' });
  const ack = await guest.request(`${url}/ack`, { method: 'POST', form: true, body: { _csrf: guest.csrf, memberId: membersRows.rows[2].id, visitId: visitRows.rows[0].id } });
  assert.equal(ack.status, 302);
  const after = await guest.request(url);
  assert.match(after.text, /أقرّ: هدى/);
});

test('الإقرار بزيارة مش موجودة أو باسم حد بره العيلة بيترفض', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const owner = new Client(server.base);
  await owner.signup('منى', 'mona@example.com');
  const { familyId } = JSON.parse((await owner.createFamily(sampleFamily)).text);
  const { url } = JSON.parse((await owner.request(`/api/families/${familyId}/share`, { method: 'POST', headers: { 'x-csrf': owner.csrf } })).text);

  const other = new Client(server.base);
  await other.signup('سامي', 'samy@example.com');
  await other.createFamily({ ...sampleFamily, name: 'عيلة تانية', members: [{ name: 'سامي', offDays: [] }, { name: 'نور', offDays: [] }] });
  const otherMembers = await server.db.execute({ sql: 'SELECT m.id FROM members m JOIN families f ON f.id = m.family_id WHERE f.name = ?', args: ['عيلة تانية'] });

  const guest = new Client(server.base);
  await guest.request(url);
  const bad = await guest.request(`${url}/ack`, { method: 'POST', form: true, body: { _csrf: guest.csrf, memberId: otherMembers.rows[0].id, visitId: 999 } });
  assert.equal(bad.status, 400);
});

test('عزل البيانات بين المستخدمين', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const owner = new Client(server.base);
  await owner.signup('منى', 'mona@example.com');
  const { familyId } = JSON.parse((await owner.createFamily(sampleFamily)).text);
  const stranger = new Client(server.base);
  await stranger.signup('سامي', 'samy@example.com');
  assert.equal((await stranger.request(`/app/f/${familyId}`)).status, 404);
  assert.equal((await stranger.request(`/api/families/${familyId}/share`, { method: 'POST', headers: { 'x-csrf': stranger.csrf } })).status, 404);
  assert.equal((await stranger.request(`/app/f/${familyId}/delete`, { method: 'POST', form: true, body: { _csrf: stranger.csrf } })).status, 404);
});

test('CSRF مطلوب على التعديلات', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const { familyId } = JSON.parse((await client.createFamily(sampleFamily)).text);
  const noToken = await client.request(`/api/families/${familyId}/visits`, { method: 'POST', body: { memberId: 1, day: '2026-12-26', summary: 'زيارة' } });
  assert.equal(noToken.status, 403);
});

test('حذف السجل بيمسح الأدوار والزيارات واللينك', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const { familyId } = JSON.parse((await client.createFamily(sampleFamily)).text);
  const { url } = JSON.parse((await client.request(`/api/families/${familyId}/share`, { method: 'POST', headers: { 'x-csrf': client.csrf } })).text);
  const removed = await client.request(`/app/f/${familyId}/delete`, { method: 'POST', form: true, body: { _csrf: client.csrf } });
  assert.equal(removed.status, 302);
  const guest = new Client(server.base);
  assert.equal((await guest.request(url)).status, 404);
  const membersCount = await server.db.execute({ sql: 'SELECT COUNT(*) AS n FROM members' });
  assert.equal(Number(membersCount.rows[0].n), 0);
});

test('مينفعش يفضل أخ واحد في السجل', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const { familyId } = JSON.parse((await client.createFamily(sampleFamily)).text);
  const membersRows = await server.db.execute({ sql: 'SELECT id FROM members ORDER BY position' });
  const first = await client.request(`/api/families/${familyId}/members/${membersRows.rows[0].id}/delete`, { method: 'POST', headers: { 'x-csrf': client.csrf } });
  assert.equal(first.status, 200);
  const second = await client.request(`/api/families/${familyId}/members/${membersRows.rows[1].id}/delete`, { method: 'POST', headers: { 'x-csrf': client.csrf } });
  assert.equal(second.status, 400);
});

test('مينفعش الأخ يقرّ على زيارته', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const owner = new Client(server.base);
  await owner.signup();
  const { familyId } = JSON.parse((await owner.createFamily(sampleFamily)).text);
  const { url } = JSON.parse((await owner.request(`/api/families/${familyId}/share`, { method: 'POST', headers: { 'x-csrf': owner.csrf } })).text);
  const membersRows = await server.db.execute({ sql: 'SELECT id FROM members ORDER BY position' });
  const guest = new Client(server.base);
  await guest.request(url);
  await guest.request(`${url}/visit`, { method: 'POST', form: true, body: { _csrf: guest.csrf, memberId: membersRows.rows[0].id, day: '2026-12-26', summary: 'زيارة' } });
  const visits = await server.db.execute({ sql: 'SELECT id FROM visits' });
  const selfAck = await guest.request(`${url}/ack`, { method: 'POST', form: true, body: { _csrf: guest.csrf, memberId: membersRows.rows[0].id, visitId: visits.rows[0].id } });
  assert.equal(selfAck.status, 400);
});
