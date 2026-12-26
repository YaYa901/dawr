const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const toDate = (iso) => new Date(`${iso}T00:00:00Z`);

export const dayName = (iso) => WEEKDAYS[toDate(iso).getUTCDay()];
export const shortDate = (iso) => `${toDate(iso).getUTCDate()} ${MONTHS[toDate(iso).getUTCMonth()]}`;
export const fullDate = (iso) => `${dayName(iso)} ${shortDate(iso)}`;
export const relativeDay = (iso, today) => {
  const diff = Math.round((toDate(iso) - toDate(today)) / 86400000);
  if (diff === 0) return 'النهارده';
  if (diff === 1) return 'بكرة';
  if (diff === -1) return 'امبارح';
  if (diff > 1 && diff <= 6) return `بعد ${diff} أيام`;
  if (diff < -1 && diff >= -6) return `قبل ${Math.abs(diff)} أيام`;
  return fullDate(iso);
};

const csrfField = (csrf) => `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;

function layout({ title, description, body, user = null, active = '', page = '', scripts = true }) {
  const navLink = (href, label, key) => `<a class="nav-link${active === key ? ' is-active' : ''}" href="${href}">${label}</a>`;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#2f3a2c">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232f3a2c'/%3E%3Ccircle cx='16' cy='11' r='3.2' fill='%23e7d9b6'/%3E%3Cpath d='M9 24c0-4 3.1-6.4 7-6.4s7 2.4 7 6.4' stroke='%23e7d9b6' stroke-width='2.2' fill='none' stroke-linecap='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/styles.css">
</head>
<body data-page="${esc(page)}">
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <span class="brand-mark">دور</span>
      <span class="brand-note">مناوبة رعاية الوالد</span>
    </a>
    <nav class="nav">
      ${user
        ? `${navLink('/app', 'سجلاتي', 'app')}
      <form method="post" action="/logout">${csrfField(user.csrf ?? '')}<button class="link-button" type="submit">خروج</button></form>`
        : `${navLink('/login', 'دخول', 'login')}
      <a class="btn btn-small" href="/signup">ابدأ</a>`}
    </nav>
  </div>
</header>
<main>
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <p class="small muted">دور بينظّم المناوبة بين الأخوات، مش بديل عن الطبيب ولا عن متابعة الحالة. <a href="/privacy">الخصوصية</a></p>
  </div>
</footer>
${scripts ? '<script src="/app.js" defer></script>' : ''}
</body>
</html>`;
}

function sampleWeek() {
  const rows = [
    { day: 'الخميس 24', who: 'منى', state: 'راحت ✓' },
    { day: 'الجمعة 25', who: 'أحمد', state: 'دوره' },
    { day: 'السبت 26', who: 'هدى', state: 'مش هتقدر — اتحوّل لأحمد' },
    { day: 'الأحد 27', who: 'منى', state: 'دورها' },
  ];
  return `<div class="sample">
    <div class="sample-head"><span class="tag">مثال</span><strong>الوالدة — الشهر ده</strong><span class="small muted">٣ أخوات</span></div>
    <ul class="sample-rows">
      ${rows.map((row) => `<li><span class="sample-day">${row.day}</span><span class="sample-who">${row.who}</span><span class="sample-state">${row.state}</span></li>`).join('')}
    </ul>
    <p class="sample-note">هدى اعتذرت يومها، فاليوم اتحوّل لأحمد، والأيام الجاية اتوزّعت من جديد بالتساوي.</p>
  </div>`;
}

export function landingPage({ user }) {
  const body = `
  <section class="hero wrap">
    <div class="hero-copy">
      <span class="eyebrow">لأخوات بيعتنوا بوالدهم</span>
      <h1>مين رايح النهارده؟ وسجل واحد بدل الخناقة على واتساب.</h1>
      <p class="lead">الوالد أو الوالدة محتاجين حد يزور كل يوم. الأدوار بتتكتب مرة، وبعد أول أسبوع واحد بيسافر وواحد بيتعب، والكلام بيرجع من الأول. دور بيوزّع الأيام على الأخوات بالتساوي، ولو حد اعتذر اليوم بيتحوّل لواحد تاني والأيام الباقية بتتوزع من جديد، وكل زيارة بتتسجل ويقرّ عليها حد من العيلة.</p>
      <div class="hero-actions">
        <a class="btn" href="${user ? '/app/new' : '/signup'}">افتح سجل مناوبة</a>
        ${user ? '' : '<a class="btn btn-ghost" href="/login">عندي حساب</a>'}
      </div>
      <p class="small muted">محتاج أسماء الأخوات وأيام البداية والنهاية. مفيش حساب لكل واحد — لينك واحد للعيلة.</p>
    </div>
    ${sampleWeek()}
  </section>

  <section class="wrap section">
    <h2 class="section-title">اللي بيحصل في كل بيت</h2>
    <div class="cards">
      <article class="card"><h3>الدور بيفضل على واحد</h3><p>اللي فاضي أكتر بيعمل أكتر، واللي مشغول بيفضل مشغول، ومحدش بيحسب.</p></article>
      <article class="card"><h3>الاعتذار بيكسر الجدول</h3><p>واحد بيسافر أو يتعب، واليوم يقعد من غير حد، أو حد تاني يروح من غير ما حد يعرف.</p></article>
      <article class="card"><h3>مفيش سجل للزيارات</h3><p>الدكتور بيسأل: الدوا اتاخد؟ الضغط اتقاس امتى؟ ومحدش فاكر بالظبط.</p></article>
    </div>
  </section>

  <section class="wrap section">
    <h2 class="section-title">إزاي بتشتغل</h2>
    <ol class="steps">
      <li><span class="step-num">1</span><div><h3>سجّل الأخوات والمدة</h3><p>أسماء الأخوات، وأي يوم في الأسبوع مش متاح لواحد فيهم.</p></div></li>
      <li><span class="step-num">2</span><div><h3>الأيام بتتوزّع بالتساوي</h3><p>كل يوم ليه دور، والأوزان بتتظبط لوحدها: اللي أخد أيام أكتر بيستريح في اللي بعده.</p></div></li>
      <li><span class="step-num">3</span><div><h3>اعتذار؟ بيتظبط لوحده</h3><p>اضغط «مش هقدر» على اليوم، واليوم بيتحوّل لأقل واحد مشغول، والأيام الجاية بتتوزع من جديد.</p></div></li>
      <li><span class="step-num">4</span><div><h3>سجّل الزيارة</h3><p>مين راح، وإيه اللي حصل. وأي حد من العيلة يقدر يقرّ إنه شاف السجل.</p></div></li>
    </ol>
  </section>

  <section class="wrap section">
    <div class="limits">
      <h2 class="section-title">اللي الأداة مش بتعمله (بصراحة)</h2>
      <ul class="check-list">
        <li>مش بتتابع حالة طبية ولا بتفكّر بالدوا؛ بتسجل اللي بتحكيه.</li>
        <li>مفيش إشعارات موبايل ولا رسايل تلقائية. اللي عايز يعرف بيفتح اللينك.</li>
        <li>الإقرار معناه إن الأخ فتح السجل وشافه، مش توقيع قانوني.</li>
        <li>مفيش حساب لكل واحد: اللينك واحد للعيلة، فأي حد معاه اللينك يقدر يسجل.</li>
      </ul>
    </div>
  </section>`;
  return layout({ title: 'دور — مناوبة رعاية الوالد بين الأخوات', description: 'وزّع أيام زيارة الوالد على الأخوات، ولو حد اعتذر اليوم بيتحوّل لواحد تاني، وسجل زيارات يقرّ عليه العيلة.', body, user, page: 'landing' });
}

export function authPage({ mode, csrf, errors = [], value = {} }) {
  const isSignup = mode === 'signup';
  const body = `
  <section class="auth wrap">
    <div class="auth-card">
      <h1>${isSignup ? 'اعمل حساب وابدأ سجل' : 'ادخل على سجلاتك'}</h1>
      <p class="muted">${isSignup ? 'اسم وبريد وكلمة مرور.' : 'بريدك وكلمة المرور.'}</p>
      ${errors.length ? `<ul class="errors">${errors.map((error) => `<li>${esc(error)}</li>`).join('')}</ul>` : ''}
      <form method="post" action="${isSignup ? '/signup' : '/login'}" class="stack">
        ${csrfField(csrf)}
        ${isSignup ? `<label class="field"><span>الاسم</span><input name="name" autocomplete="name" required maxlength="60" value="${esc(value.name ?? '')}"></label>` : ''}
        <label class="field"><span>البريد الإلكتروني</span><input type="email" name="email" autocomplete="email" required maxlength="120" dir="ltr" value="${esc(value.email ?? '')}"></label>
        <label class="field"><span>كلمة المرور</span><input type="password" name="password" autocomplete="${isSignup ? 'new-password' : 'current-password'}" required minlength="8" maxlength="200"></label>
        <button class="btn btn-block" type="submit">${isSignup ? 'إنشاء الحساب' : 'دخول'}</button>
      </form>
      <p class="small muted auth-switch">${isSignup ? 'عندك حساب؟ <a href="/login">ادخل</a>' : 'جديد؟ <a href="/signup">اعمل حساب</a>'}</p>
    </div>
  </section>`;
  return layout({ title: isSignup ? 'حساب جديد — دور' : 'دخول — دور', description: 'دخول أو إنشاء حساب على دور.', body, page: 'auth', scripts: false });
}

export function dashboardPage({ user, families }) {
  const body = `
  <section class="wrap section-tight">
    <div class="page-head">
      <div><h1>سجلاتك</h1><p class="muted">${families.length ? 'كل سجل ليه أدوار وزيارات.' : 'لسه مفيش سجلات.'}</p></div>
      <a class="btn" href="/app/new">سجل جديد</a>
    </div>
    ${families.length
      ? `<ul class="family-list">${families.map((family) => `<li class="family-row">
          <a class="family-main" href="/app/f/${family.id}">
            <span class="family-title">${esc(family.name)}</span>
            <span class="small muted">${esc(family.patient_name)}${family.place ? ` · ${esc(family.place)}` : ''} · ${family.member_count} أخوات · ${family.visit_count} زيارة</span>
          </a>
          <span class="small muted num">${esc(fullDate(family.starts_on))} → ${esc(fullDate(family.ends_on))}</span>
        </li>`).join('')}</ul>`
      : `<div class="empty"><p>السجل بياخد دقيقتين: اسم الوالد، أسماء الأخوات، والمدة.</p><a class="btn" href="/app/new">افتح سجل</a></div>`}
  </section>`;
  return layout({ title: 'سجلاتي — دور', description: 'سجلات مناوبة رعاية الوالد.', body, user, active: 'app', page: 'dashboard' });
}

export function newFamilyPage({ user, csrf, today }) {
  const body = `
  <section class="wrap section-tight narrow">
    <div class="page-head"><div><h1>سجل جديد</h1><p class="muted">اسم الوالد، أسماء الأخوات، والمدة. أيام الأسبوع اللي حد مش متاح فيها اختيارية.</p></div></div>
    <form id="family-form" class="stack card card-pad" novalidate>
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      <label class="field"><span>اسم السجل</span><input name="name" required maxlength="80" placeholder="مثال: الوالدة — ديسمبر ويناير"></label>
      <div class="row-2">
        <label class="field"><span>اسم الوالد أو الوالدة</span><input name="patientName" required maxlength="60" placeholder="مثال: الحاجة زينب"></label>
        <label class="field"><span>المكان (اختياري)</span><input name="place" maxlength="120" placeholder="مثال: بيتها في المنصورة"></label>
      </div>
      <div class="row-2">
        <label class="field"><span>من</span><input type="date" name="startsOn" required value="${esc(today)}"><span class="hint">السنة/الشهر/اليوم</span></label>
        <label class="field"><span>لحد</span><input type="date" name="endsOn" required><span class="hint">السنة/الشهر/اليوم</span></label>
      </div>
      <div class="members" id="members"></div>
      <button class="btn btn-ghost btn-block" type="button" id="add-member">+ ضيف أخ</button>
      <ul class="errors" id="form-errors" hidden></ul>
      <button class="btn btn-block" type="submit">احفظ السجل</button>
      <p class="small muted" id="form-status" role="status"></p>
    </form>
  </section>
  <template id="member-template">
    <div class="member-block">
      <input class="member-name" placeholder="اسم الأخ" maxlength="60">
      <div class="off-days">
        ${WEEKDAYS.map((label, index) => `<label class="off-chip"><input type="checkbox" value="${index}"><span>${label}</span></label>`).join('')}
      </div>
      <button class="link-button remove-member" type="button" aria-label="شيل الأخ">×</button>
    </div>
  </template>`;
  return layout({ title: 'سجل جديد — دور', description: 'افتح سجل مناوبة جديد.', body, user, active: 'app', page: 'new-family' });
}

function dayCard({ item, members, today, readOnly, familyId, csrf }) {
  const member = members.find((row) => Number(row.id) === Number(item.memberId));
  const isToday = item.day === today;
  const isPast = item.day < today;
  return `<li class="day-card${isToday ? ' is-today' : ''}${isPast ? ' is-past' : ''}${item.status === 'done' ? ' is-done' : ''}">
    <div class="day-top">
      <span class="day-name">${esc(dayName(item.day))}</span>
      <span class="day-date num">${esc(shortDate(item.day))}</span>
      ${isToday ? '<span class="chip chip-today">النهارده</span>' : ''}
    </div>
    <div class="day-who">${member ? esc(member.name) : 'مفيش حد'}</div>
    ${item.replaced ? `<span class="small muted">بدل ${esc(item.replaced)}</span>` : ''}
    ${item.status === 'done' ? '<span class="chip chip-ok">تمت الزيارة</span>' : ''}
    ${readOnly ? '' : `<div class="day-actions">
      <button class="mini" data-action="done" data-day="${item.day}" data-member="${item.memberId ?? ''}" type="button">رحت</button>
      <button class="mini mini-warn" data-action="skip" data-day="${item.day}" data-member="${item.memberId ?? ''}" type="button">مش هقدر</button>
    </div>`}
  </li>`;
}

function board({ family, members, plan, visits, acks, today, readOnly, csrf, token, familyId }) {
  const todayTurn = plan.todayTurn;
  const todayMember = todayTurn ? members.find((member) => Number(member.id) === Number(todayTurn.memberId)) : null;
  const ackByVisit = new Map();
  for (const ack of acks) {
    const list = ackByVisit.get(Number(ack.visit_id)) ?? [];
    list.push(Number(ack.member_id));
    ackByVisit.set(Number(ack.visit_id), list);
  }
  return `
  <div class="today-banner${todayTurn && todayTurn.status === 'done' ? ' is-done' : ''}">
    <div>
      <span class="small muted">دور النهارده — ${esc(fullDate(today))}</span>
      <h2>${todayMember ? esc(todayMember.name) : 'مفيش حد متعيّن'}</h2>
      ${todayTurn && todayTurn.replaced ? `<span class="small muted">اليوم اتحوّل من ${esc(todayTurn.replaced)}</span>` : ''}
      ${todayTurn && todayTurn.status === 'done' ? '<span class="chip chip-ok">تمت الزيارة النهارده</span>' : ''}
    </div>
    ${readOnly ? '' : `<div class="today-actions">
      <button class="btn btn-small" data-action="done" data-day="${today}" data-member="${todayTurn?.memberId ?? ''}" type="button">رحت النهارده</button>
      <button class="btn btn-small btn-ghost" data-action="skip" data-day="${today}" data-member="${todayTurn?.memberId ?? ''}" type="button">مش هقدر</button>
    </div>`}
  </div>

  <div class="grid">
    <div class="main-col">
      <section class="card card-pad">
        <div class="card-head"><h2>الأدوار</h2><span class="small muted">${plan.days.length} يوم</span></div>
        <ul class="day-grid">${plan.days.map((item) => dayCard({ item, members, today, readOnly, familyId, csrf })).join('')}</ul>
      </section>

      <section class="card card-pad">
        <div class="card-head"><h2>سجل الزيارات</h2><span class="small muted">${visits.length} زيارة</span></div>
        ${visits.length
          ? `<ul class="visit-list">${visits.map((visit) => {
              const ackers = (ackByVisit.get(Number(visit.id)) ?? []).map((id) => members.find((member) => Number(member.id) === id)?.name).filter(Boolean);
              return `<li class="visit">
                <div class="visit-main">
                  <span class="visit-who">${esc(visit.member_name)}</span>
                  <span class="small muted num">${esc(fullDate(visit.day))}</span>
                  <p class="visit-summary">${esc(visit.summary)}</p>
                  <span class="small muted">${ackers.length ? `أقرّ: ${ackers.map(esc).join('، ')}` : 'محدش أقرّ لسه'}</span>
                </div>
                ${readOnly
                  ? `<form method="post" action="/s/${esc(token)}/ack" class="ack-form">
                      ${csrfField(csrf)}
                      <input type="hidden" name="visitId" value="${visit.id}">
                      <select name="memberId">${members.filter((member) => Number(member.id) !== Number(visit.member_id)).map((member) => `<option value="${member.id}">${esc(member.name)}</option>`).join('')}</select>
                      <button class="btn btn-small" type="submit">أقرّ</button>
                    </form>`
                  : ''}
              </li>`;
            }).join('')}</ul>`
          : '<p class="muted">لسه مفيش زيارات مسجّلة.</p>'}
      </section>
    </div>

    <aside class="side-col">
      <section class="card card-pad">
        <h2>التوزيع</h2>
        <table class="load-table">
          <thead><tr><th>الأخ</th><th>أيام</th><th>زيارات</th><th>اعتذارات</th></tr></thead>
          <tbody>${plan.load.map((row) => `<tr>
            <td>${esc(row.name)}</td>
            <td class="num">${row.days}</td>
            <td class="num">${row.done}</td>
            <td class="num">${row.declined || '—'}</td>
          </tr>`).join('')}</tbody>
        </table>
        <p class="small muted math">المجموع ${plan.load.reduce((sum, row) => sum + row.days, 0)} يوم على ${plan.load.length} أخوات.</p>
      </section>

      <section class="card card-pad">
        <h2>الأخوات والأيام</h2>
        <ul class="member-list">${members.map((member) => {
          const off = String(member.off_days ?? '').split(',').filter(Boolean).map(Number);
          return `<li>
            <span>${esc(member.name)}</span>
            <span class="small muted">${off.length ? off.map((day) => WEEKDAYS[day]).join('، ') : 'متاح كل يوم'}</span>
          </li>`;
        }).join('')}</ul>
        ${readOnly ? '' : `<form id="add-member-form" class="inline-form">
          <input name="name" placeholder="اسم أخ جديد" maxlength="60">
          <button class="btn btn-small" type="submit">ضيف</button>
        </form>`}
      </section>

      ${readOnly ? '' : `<section class="card card-pad">
        <h2>شارك مع الأخوات</h2>
        <p class="small muted">لينك واحد للعيلة: يشوفوا الأدوار، يسجلوا زيارة، ويقروا على زيارات بعض.</p>
        ${family.share_token
          ? `<div class="share-box"><code class="share-link" dir="ltr">/s/${esc(family.share_token.slice(0, 8))}…${esc(family.share_token.slice(-6))}</code><button class="btn btn-small copy" type="button" data-copy="/s/${esc(family.share_token)}">انسخ اللينك</button></div>`
          : '<button class="btn btn-small" id="make-share" type="button">اعمل لينك مشاركة</button>'}
      </section>

      <section class="card card-pad danger-zone">
        <h2>حذف السجل</h2>
        <p class="small muted">بيتمسح كل حاجة: الأدوار والزيارات ولينك المشاركة.</p>
        <form method="post" action="/app/f/${family.id}/delete" onsubmit="return confirm('متأكد إنك عايز تحذف السجل؟')">
          ${csrfField(csrf)}
          <button class="btn btn-danger btn-small" type="submit">احذف السجل</button>
        </form>
      </section>`}
    </aside>
  </div>`;
}

export function familyPage({ user, csrf, family, members, plan, visits, acks, today, shareUrl }) {
  const body = `
  <section class="wrap section-tight">
    <div class="plan-top" data-family-id="${family.id}">
      <div>
        <a class="back" href="/app">→ كل السجلات</a>
        <h1>${esc(family.name)}</h1>
        <p class="muted">${esc(family.patient_name)}${family.place ? ` · ${esc(family.place)}` : ''} · ${esc(fullDate(family.starts_on))} → ${esc(fullDate(family.ends_on))}</p>
      </div>
    </div>
    ${board({ family, members, plan, visits, acks, today, readOnly: false, csrf, familyId: family.id })}
    <section class="card card-pad">
      <h2>سجّل زيارة</h2>
      <form id="visit-form" class="stack">
        <div class="row-3">
          <label class="field"><span>مين زار</span><select name="memberId">${members.map((member) => `<option value="${member.id}">${esc(member.name)}</option>`).join('')}</select></label>
          <label class="field"><span>التاريخ</span><input type="date" name="day" value="${esc(today)}" required></label>
          <label class="field"><span>إيه اللي حصل</span><input name="summary" maxlength="300" placeholder="مثال: الدوا اتاخد، الضغط ١٢٠/٨٠" required></label>
        </div>
        <ul class="errors" id="visit-errors" hidden></ul>
        <button class="btn" type="submit">سجّل الزيارة</button>
      </form>
    </section>
  </section>`;
  return layout({ title: `${family.name} — دور`, description: 'أدوار وسجل زيارات.', body, user, active: 'app', page: 'family' });
}

export function sharePage({ family, csrf, token, members, plan, visits, acks, today, message }) {
  const body = `
  <section class="wrap section-tight">
    <p class="share-banner">ده لينك العيلة. تقدر تشوف الأدوار، تسجل زيارة، وتقرّ على زيارة حد تاني. مش محتاج حساب.</p>
    <div class="plan-top">
      <div>
        <a class="back" href="/signup">اعمل سجل لعيلتك</a>
        <h1>${esc(family.name)}</h1>
        <p class="muted">${esc(family.patient_name)}${family.place ? ` · ${esc(family.place)}` : ''}</p>
      </div>
    </div>
    ${message ? `<p class="ok-banner">${esc(message)}</p>` : ''}
    ${board({ family, members, plan, visits, acks, today, readOnly: true, csrf, token })}
    <section class="card card-pad">
      <h2>سجّل زيارة</h2>
      <form method="post" action="/s/${esc(token)}/visit" class="stack">
        ${csrfField(csrf)}
        <div class="row-3">
          <label class="field"><span>مين زار</span><select name="memberId">${members.map((member) => `<option value="${member.id}">${esc(member.name)}</option>`).join('')}</select></label>
          <label class="field"><span>التاريخ</span><input type="date" name="day" value="${esc(today)}" required></label>
          <label class="field"><span>إيه اللي حصل</span><input name="summary" maxlength="300" required></label>
        </div>
        <button class="btn" type="submit">سجّل الزيارة</button>
      </form>
    </section>
    <section class="card card-pad">
      <h2>مش هقدر على دوري</h2>
      <p class="small muted">اختار اسمك واليوم، واليوم هيتحوّل لأقل واحد مشغول.</p>
      <form method="post" action="/s/${esc(token)}/skip" class="stack">
        ${csrfField(csrf)}
        <div class="row-3">
          <label class="field"><span>اسمك</span><select name="memberId">${members.map((member) => `<option value="${member.id}">${esc(member.name)}</option>`).join('')}</select></label>
          <label class="field"><span>اليوم</span><input type="date" name="day" value="${esc(today)}" required></label>
          <label class="field"><span>السبب (اختياري)</span><input name="note" maxlength="200" placeholder="مثال: مسافر"></label>
        </div>
        <button class="btn btn-ghost" type="submit">مش هقدر أروح</button>
      </form>
    </section>
  </section>`;
  return layout({ title: `${family.name} — دور العيلة`, description: 'أدوار وسجل زيارات العيلة.', body, page: 'share' });
}

export function privacyPage({ user }) {
  const body = `<section class="wrap section-tight narrow prose">
    <h1>الخصوصية</h1>
    <ul class="check-list">
      <li><strong>الحساب:</strong> اسمك وبريدك وكلمة مرور مشفّرة (scrypt).</li>
      <li><strong>السجل:</strong> اسم الوالد، أسماء الأخوات، الأدوار، والزيارات. دي بيانات عيلتك، وبتتقري في حسابك بس.</li>
      <li><strong>لينك العيلة:</strong> أي حد معاه اللينك يقدر يشوف السجل ويسجّل زيارة ويقرّ. متبعتوش لغير العيلة.</li>
      <li><strong>الكوكيز:</strong> كوكي جلسة وكوكي حماية من الطلبات المزوّرة. مفيش تتبّع ولا إعلانات.</li>
      <li><strong>الحذف:</strong> حذف السجل بيمسح الأدوار والزيارات والإقرارات واللينك نهائي.</li>
    </ul>
    <p class="small muted">بيانات الحالة الصحية بتتكتب في ملاحظات الزيارة. اكتب اللي محتاجه بس، ومتكتبش تفاصيل طبية مش لازم تتخزن.</p>
  </section>`;
  return layout({ title: 'الخصوصية — دور', description: 'إيه البيانات اللي بتتجمع وإزاي بتتخزن.', body, user, page: 'privacy', scripts: false });
}

export function notFoundPage({ user }) {
  const body = `<section class="wrap section-tight narrow center">
    <h1>الصفحة مش موجودة</h1>
    <p class="muted">يمكن اللينك قديم أو السجل اتحذف.</p>
    <a class="btn" href="${user ? '/app' : '/'}">${user ? 'سجلاتي' : 'الصفحة الرئيسية'}</a>
  </section>`;
  return layout({ title: 'مش موجودة — دور', description: 'الصفحة مش موجودة.', body, user, page: 'notfound', scripts: false });
}
