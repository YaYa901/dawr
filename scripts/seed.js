/**
 * بيانات تجريبية للتطوير والصور بس.
 * بيرفض يشتغل في الإنتاج عشان مفيش حسابات وهمية على نسخة حقيقية.
 */
import { openDb, createUser, createFamily, listMembers, addVisit, addAck, setTurn, ensureShareToken, listVisits } from '../src/db.js';
import { hashPassword } from '../src/auth.js';

if (process.env.NODE_ENV === 'production') {
  console.error('السكربت ده للتطوير بس. مش بيشتغل في الإنتاج.');
  process.exit(1);
}

const cairo = (offsetDays = 0) => {
  const stamp = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(stamp);
};

const url = process.env.DATABASE_URL || 'file:./data/dawr.db';
const db = await openDb({ url });

const email = 'mona@example.com';
const existing = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [email] });
if (existing.rows.length) {
  console.log('الحساب التجريبي موجود بالفعل. مش هعمل حاجة.');
  process.exit(0);
}

const user = await createUser(db, { name: 'منى عبد الرحمن', email, passwordHash: hashPassword('dawr-demo-2026') });
const family = await createFamily(db, user.id, {
  name: 'الوالدة — ديسمبر ويناير',
  patientName: 'الحاجة زينب',
  place: 'بيتها في المنصورة',
  startsOn: cairo(-3),
  endsOn: cairo(11),
  members: [
    { name: 'منى', offDays: [] },
    { name: 'أحمد', offDays: [] },
    { name: 'هدى', offDays: [0] },
  ],
});
const members = await listMembers(db, family.id);
const [mona, ahmed, hoda] = members;

await setTurn(db, family.id, cairo(-3), mona.id, 'done', 'الدوا اتاخد والضغط ١٢٠/٨٠');
await addVisit(db, family.id, { memberId: mona.id, day: cairo(-3), summary: 'الدوا اتاخد، الضغط ١٢٠/٨٠، واتفقت مع الدكتور على ميعاد الأسبوع الجاي' });
await setTurn(db, family.id, cairo(-2), ahmed.id, 'done', 'زيارة قصيرة بعد الشغل');
await addVisit(db, family.id, { memberId: ahmed.id, day: cairo(-2), summary: 'زيارة قصيرة بعد الشغل، الأكل كفاية لحد بكرة' });
await setTurn(db, family.id, cairo(-1), hoda.id, 'skipped', 'كانت في شغل');
await setTurn(db, family.id, cairo(0), mona.id, 'skipped', 'مسافرة يومين');

const visits = await listVisits(db, family.id);
if (visits.length > 1) await addAck(db, family.id, visits[1].id, ahmed.id);
if (visits.length) await addAck(db, family.id, visits[0].id, hoda.id);

const token = await ensureShareToken(db, family.id);
console.log(`اتعمل حساب تجريبي: ${email} / dawr-demo-2026`);
console.log(`السجل: ${family.id} — لينك العيلة: /s/${token}`);
db.close();
