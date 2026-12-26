import { createClient } from '@libsql/client';
import { randomBytes } from 'node:crypto';
import { migrate } from './migrations.js';

export async function openDb({ url = 'file:./data/dawr.db', authToken } = {}) {
  const client = createClient(authToken ? { url, authToken } : { url });
  await migrate(client);
  return client;
}

const now = () => new Date().toISOString();
const publicId = (prefix) => `${prefix}_${randomBytes(9).toString('hex')}`;

export async function createUser(db, { name, email, passwordHash }) {
  const result = await db.execute({
    sql: 'INSERT INTO users (public_id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    args: [publicId('u'), name, email, passwordHash, now()],
  });
  return findUserById(db, Number(result.lastInsertRowid));
}
export async function findUserByEmail(db, email) {
  const r = await db.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [email] });
  return r.rows[0] ?? null;
}
export async function findUserById(db, id) {
  const r = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
  return r.rows[0] ?? null;
}
export async function createSession(db, userId, token, ttlDays = 30) {
  const created = new Date();
  const expires = new Date(created.getTime() + ttlDays * 86400000);
  await db.execute({ sql: 'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', args: [token, userId, created.toISOString(), expires.toISOString()] });
}
export async function findSessionUser(db, token) {
  if (!token) return null;
  const r = await db.execute({ sql: 'SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', args: [token] });
  const row = r.rows[0];
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.execute({ sql: 'DELETE FROM sessions WHERE token = ?', args: [token] });
    return null;
  }
  return row;
}
export async function deleteSession(db, token) {
  if (token) await db.execute({ sql: 'DELETE FROM sessions WHERE token = ?', args: [token] });
}

// ---------- العيلة ----------
export async function createFamily(db, userId, { name, patientName, place, startsOn, endsOn, members }) {
  const result = await db.execute({
    sql: 'INSERT INTO families (user_id, name, patient_name, place, starts_on, ends_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    args: [userId, name, patientName, place, startsOn, endsOn, now()],
  });
  const familyId = Number(result.lastInsertRowid);
  let position = 1;
  for (const member of members) {
    await db.execute({
      sql: 'INSERT INTO members (family_id, name, phone_hint, off_days, position) VALUES (?, ?, ?, ?, ?)',
      args: [familyId, member.name, member.phoneHint ?? '', (member.offDays ?? []).join(','), position++],
    });
  }
  return findFamily(db, familyId);
}
export async function findFamily(db, id) {
  const r = await db.execute({ sql: 'SELECT * FROM families WHERE id = ?', args: [id] });
  return r.rows[0] ?? null;
}
export async function findFamilyForUser(db, id, userId) {
  const r = await db.execute({ sql: 'SELECT * FROM families WHERE id = ? AND user_id = ?', args: [id, userId] });
  return r.rows[0] ?? null;
}
export async function findFamilyByToken(db, token) {
  const r = await db.execute({ sql: 'SELECT * FROM families WHERE share_token = ?', args: [token] });
  return r.rows[0] ?? null;
}
export async function listFamilies(db, userId) {
  const r = await db.execute({
    sql: `SELECT f.*, (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id) AS member_count,
      (SELECT COUNT(*) FROM visits v WHERE v.family_id = f.id) AS visit_count
      FROM families f WHERE f.user_id = ? ORDER BY f.created_at DESC`,
    args: [userId],
  });
  return r.rows;
}
export async function deleteFamily(db, id) {
  await db.execute({ sql: 'DELETE FROM families WHERE id = ?', args: [id] });
}
export async function ensureShareToken(db, familyId) {
  const family = await findFamily(db, familyId);
  if (family?.share_token) return family.share_token;
  const token = randomBytes(32).toString('hex');
  await db.execute({ sql: 'UPDATE families SET share_token = ? WHERE id = ?', args: [token, familyId] });
  return token;
}

export async function listMembers(db, familyId) {
  const r = await db.execute({ sql: 'SELECT * FROM members WHERE family_id = ? ORDER BY position ASC, id ASC', args: [familyId] });
  return r.rows;
}
export async function addMember(db, familyId, { name, offDays = [] }) {
  const count = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM members WHERE family_id = ?', args: [familyId] });
  const result = await db.execute({
    sql: 'INSERT INTO members (family_id, name, phone_hint, off_days, position) VALUES (?, ?, ?, ?, ?)',
    args: [familyId, name, '', offDays.join(','), Number(count.rows[0].n) + 1],
  });
  return Number(result.lastInsertRowid);
}
export async function updateMemberDays(db, familyId, memberId, offDays) {
  await db.execute({ sql: 'UPDATE members SET off_days = ? WHERE id = ? AND family_id = ?', args: [offDays.join(','), memberId, familyId] });
}
export async function deleteMember(db, familyId, memberId) {
  const used = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM visits WHERE family_id = ? AND member_id = ?', args: [familyId, memberId] });
  if (Number(used.rows[0].n) > 0) return false;
  await db.execute({ sql: 'DELETE FROM turns WHERE family_id = ? AND member_id = ?', args: [familyId, memberId] });
  await db.execute({ sql: 'DELETE FROM members WHERE id = ? AND family_id = ?', args: [memberId, familyId] });
  return true;
}

// ---------- الأدوار ----------
export async function listTurns(db, familyId) {
  const r = await db.execute({ sql: 'SELECT * FROM turns WHERE family_id = ? ORDER BY day ASC', args: [familyId] });
  return r.rows;
}
export async function setTurn(db, familyId, day, memberId, status = 'planned', note = '') {
  await db.execute({
    sql: `INSERT INTO turns (family_id, member_id, day, status, note, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(family_id, day) DO UPDATE SET member_id = excluded.member_id, status = excluded.status, note = excluded.note, updated_at = excluded.updated_at`,
    args: [familyId, memberId, day, status, note, now()],
  });
}
export async function saveTurns(db, familyId, turns) {
  for (const turn of turns) await setTurn(db, familyId, turn.day, turn.memberId, turn.status, turn.note ?? '');
}
export async function skipDay(db, familyId, day, note = '') {
  await db.execute({
    sql: `INSERT INTO turns (family_id, member_id, day, status, note, updated_at) VALUES (?, NULL, ?, 'skipped', ?, ?)
      ON CONFLICT(family_id, day) DO UPDATE SET member_id = NULL, status = 'skipped', note = excluded.note, updated_at = excluded.updated_at`,
    args: [familyId, day, note, now()],
  });
}

export async function listVisits(db, familyId) {
  const r = await db.execute({
    sql: 'SELECT v.*, m.name AS member_name FROM visits v JOIN members m ON m.id = v.member_id WHERE v.family_id = ? ORDER BY v.day DESC, v.id DESC',
    args: [familyId],
  });
  return r.rows;
}
export async function addVisit(db, familyId, { memberId, day, summary }) {
  const result = await db.execute({
    sql: 'INSERT INTO visits (family_id, member_id, day, summary, created_at) VALUES (?, ?, ?, ?, ?)',
    args: [familyId, memberId, day, summary, now()],
  });
  return Number(result.lastInsertRowid);
}
export async function deleteVisit(db, familyId, visitId) {
  await db.execute({ sql: 'DELETE FROM visits WHERE id = ? AND family_id = ?', args: [visitId, familyId] });
}
export async function listAcks(db, familyId) {
  const r = await db.execute({ sql: 'SELECT * FROM acks WHERE family_id = ? ORDER BY created_at ASC', args: [familyId] });
  return r.rows;
}
export async function addAck(db, familyId, visitId, memberId) {
  await db.execute({
    sql: 'INSERT OR IGNORE INTO acks (family_id, visit_id, member_id, created_at) VALUES (?, ?, ?, ?)',
    args: [familyId, visitId, memberId, now()],
  });
}

// ---------- الخطة ----------
const DAY = 86400000;
const iso = (date) => date.toISOString().slice(0, 10);
export const toDate = (isoDate) => new Date(`${isoDate}T00:00:00Z`);
export const weekdayOf = (isoDate) => toDate(isoDate).getUTCDay();
export const daysBetween = (from, to) => {
  const list = [];
  for (let stamp = toDate(from).getTime(); stamp <= toDate(to).getTime(); stamp += DAY) list.push(iso(new Date(stamp)));
  return list;
};

/**
 * بيوزّع أيام الرعاية من النهارده لآخر المدة على الأخوات بالتساوي.
 * الأيام اللي اتعملت بتفضل زي ما هي، والأيام اللي حد اعتذر عنها بتتوزع من جديد،
 * وكل واحد ليه أيام مش متاح فيها فبيتخطاها.
 */
export function planTurns({ family, members, turns, today }) {
  const start = family.starts_on > today ? family.starts_on : today;
  const days = family.ends_on >= start ? daysBetween(start, family.ends_on) : [];
  const byDay = new Map(turns.map((turn) => [turn.day, turn]));
  const counts = new Map(members.map((member) => [Number(member.id), 0]));
  const lastAssigned = new Map(members.map((member) => [Number(member.id), '']));
  const offDays = new Map(members.map((member) => [Number(member.id), String(member.off_days ?? '').split(',').filter(Boolean).map(Number)]));

  const schedule = [];
  for (const day of days) {
    const existing = byDay.get(day);
    if (existing && existing.status === 'done' && existing.member_id) {
      const memberId = Number(existing.member_id);
      counts.set(memberId, (counts.get(memberId) ?? 0) + 1);
      lastAssigned.set(memberId, day);
      schedule.push({ day, memberId, status: 'done', note: existing.note ?? '', moved: false });
      continue;
    }
    const declinedBy = existing && existing.status === 'skipped' && existing.member_id ? Number(existing.member_id) : null;
    const weekday = weekdayOf(day);
    const available = members.filter((member) => !(offDays.get(Number(member.id)) ?? []).includes(weekday) && Number(member.id) !== declinedBy);
    const pool = available.length ? available : members;
    if (!pool.length) {
      schedule.push({ day, memberId: null, status: 'open', note: '', moved: false });
      continue;
    }
    const chosen = [...pool].sort((a, b) => {
      const diff = (counts.get(Number(a.id)) ?? 0) - (counts.get(Number(b.id)) ?? 0);
      if (diff !== 0) return diff;
      const lastA = lastAssigned.get(Number(a.id)) ?? '';
      const lastB = lastAssigned.get(Number(b.id)) ?? '';
      if (lastA !== lastB) return lastA < lastB ? -1 : 1;
      return Number(a.position) - Number(b.position);
    })[0];
    const memberId = Number(chosen.id);
    counts.set(memberId, (counts.get(memberId) ?? 0) + 1);
    lastAssigned.set(memberId, day);
    schedule.push({
      day,
      memberId,
      status: 'planned',
      note: existing?.note ?? '',
      moved: Boolean(existing && existing.member_id && Number(existing.member_id) !== memberId),
      replaced: declinedBy ? members.find((member) => Number(member.id) === declinedBy)?.name ?? null : null,
    });
  }

  const load = members.map((member) => ({
    memberId: Number(member.id),
    name: member.name,
    days: schedule.filter((item) => item.memberId === Number(member.id)).length,
    done: schedule.filter((item) => item.memberId === Number(member.id) && item.status === 'done').length,
    declined: turns.filter((turn) => turn.status === 'skipped' && Number(turn.member_id) === Number(member.id)).length,
    offDays: offDays.get(Number(member.id)) ?? [],
  }));
  const todayTurn = schedule.find((item) => item.day === today) ?? null;
  return { days: schedule, load, todayTurn, start, end: family.ends_on, openDays: schedule.filter((item) => !item.memberId).length };
}
