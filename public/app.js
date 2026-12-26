(() => {
  const csrf = () => document.querySelector('input[name="_csrf"]')?.value || '';
  const familyId = () => document.querySelector('[data-family-id]')?.dataset.familyId || '';
  const showErrors = (box, messages) => {
    box.replaceChildren(...messages.map((message) => {
      const item = document.createElement('li');
      item.textContent = String(message);
      return item;
    }));
    box.hidden = false;
  };

  const form = document.getElementById('family-form');
  if (form) {
    const membersBox = document.getElementById('members');
    const template = document.getElementById('member-template');
    const errorsBox = document.getElementById('form-errors');
    const statusBox = document.getElementById('form-status');

    const addMember = ({ name = '' } = {}) => {
      const block = template.content.firstElementChild.cloneNode(true);
      block.querySelector('.member-name').value = name;
      block.querySelector('.remove-member').addEventListener('click', () => {
        block.remove();
        if (!membersBox.children.length) addMember();
      });
      membersBox.appendChild(block);
      return block;
    };

    document.getElementById('add-member').addEventListener('click', () => addMember().querySelector('.member-name').focus());
    addMember();
    addMember();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorsBox.hidden = true;
      statusBox.textContent = 'بنحفظ…';
      const payload = {
        name: form.querySelector('[name="name"]').value.trim(),
        patientName: form.querySelector('[name="patientName"]').value.trim(),
        place: form.querySelector('[name="place"]').value.trim(),
        startsOn: form.querySelector('[name="startsOn"]').value,
        endsOn: form.querySelector('[name="endsOn"]').value,
        members: [...membersBox.querySelectorAll('.member-block')].map((block) => ({
          name: block.querySelector('.member-name').value.trim(),
          offDays: [...block.querySelectorAll('.off-days input:checked')].map((input) => Number(input.value)),
        })).filter((member) => member.name),
      };
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const response = await fetch('/api/families', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf': csrf() },
          body: JSON.stringify(payload),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          showErrors(errorsBox, data.errors?.length ? data.errors : [data.message || 'حصلت مشكلة.']);
          statusBox.textContent = '';
          return;
        }
        window.location.href = data.url;
      } catch (error) {
        showErrors(errorsBox, ['مفيش اتصال بالسيرفر. جرّب تاني.']);
        statusBox.textContent = '';
      } finally {
        button.disabled = false;
      }
    });
  }

  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = button.dataset.action;
      const day = button.dataset.day;
      let memberId = Number(button.dataset.member || 0);
      if (action === 'skip' && !memberId) {
        const select = document.querySelector('[data-skip-member]') || document.querySelector('select[name="memberId"]');
        memberId = select ? Number(select.value) : 0;
      }
      if (action === 'skip' && !window.confirm('هيتحوّل اليوم لأقل واحد مشغول. متأكد؟')) return;
      button.disabled = true;
      try {
        const response = await fetch(`/api/families/${familyId()}/days/${day}/${action}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf': csrf() },
          body: JSON.stringify({ memberId }),
        });
        if (!response.ok) throw new Error('failed');
        window.location.reload();
      } catch (error) {
        button.disabled = false;
        button.textContent = 'معلش، جرّب تاني';
      }
    });
  });

  const visitForm = document.getElementById('visit-form');
  if (visitForm) {
    const errorsBox = document.getElementById('visit-errors');
    visitForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorsBox.hidden = true;
      const payload = {
        memberId: Number(visitForm.querySelector('[name="memberId"]').value),
        day: visitForm.querySelector('[name="day"]').value,
        summary: visitForm.querySelector('[name="summary"]').value,
      };
      const button = visitForm.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const response = await fetch(`/api/families/${familyId()}/visits`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf': csrf() },
          body: JSON.stringify(payload),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          showErrors(errorsBox, data.errors?.length ? data.errors : [data.message || 'حصلت مشكلة.']);
          button.disabled = false;
          return;
        }
        window.location.reload();
      } catch (error) {
        showErrors(errorsBox, ['مفيش اتصال بالسيرفر. جرّب تاني.']);
        button.disabled = false;
      }
    });
  }

  const addMemberForm = document.getElementById('add-member-form');
  if (addMemberForm) {
    addMemberForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = addMemberForm.querySelector('[name="name"]');
      const response = await fetch(`/api/families/${familyId()}/members`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf': csrf() },
        body: JSON.stringify({ name: input.value }),
      });
      if (!response.ok) {
        input.setCustomValidity('اكتب اسم صحيح');
        input.reportValidity();
        input.setCustomValidity('');
        return;
      }
      window.location.reload();
    });
  }

  const shareButton = document.getElementById('make-share');
  if (shareButton) {
    shareButton.addEventListener('click', async () => {
      shareButton.disabled = true;
      try {
        const response = await fetch(`/api/families/${familyId()}/share`, { method: 'POST', headers: { 'x-csrf': csrf() } });
        const data = await response.json();
        if (!response.ok) throw new Error('failed');
        window.location.reload();
      } catch (error) {
        shareButton.disabled = false;
        shareButton.textContent = 'معلش، جرّب تاني';
      }
    });
  }

  const copyLink = async (text, button) => {
    const full = new URL(text, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(full);
      button.textContent = 'اتنسخ';
    } catch (error) {
      button.textContent = full;
    }
    setTimeout(() => {
      button.textContent = 'انسخ اللينك';
    }, 2200);
  };

  document.querySelectorAll('.copy[data-copy]').forEach((button) => {
    button.addEventListener('click', () => copyLink(button.dataset.copy, button));
  });
})();
