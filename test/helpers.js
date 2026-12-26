import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';
import { createApp } from '../server.js';

export const FIXED_NOW = new Date('2026-12-26T07:00:00Z'); // ٢٦ ديسمبر ٢٠٢٦، ٩ صباحاً في القاهرة

export async function startServer({ now = FIXED_NOW } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dawr-test-'));
  const db = await openDb({ url: `file:${join(dir, 'test.db')}` });
  const app = createApp({ db, clock: () => now });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    db,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }
  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }
  storeCookies(response) {
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const index = pair.indexOf('=');
      if (index > 0) this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }
  async request(path, { method = 'GET', body, headers = {}, form = false } = {}) {
    const init = { method, redirect: 'manual', headers: { ...headers } };
    const cookie = this.cookieHeader();
    if (cookie) init.headers.cookie = cookie;
    if (body !== undefined) {
      if (form) {
        init.headers['content-type'] = 'application/x-www-form-urlencoded';
        init.body = new URLSearchParams(body).toString();
      } else {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
    }
    const response = await fetch(`${this.base}${path}`, init);
    this.storeCookies(response);
    return { status: response.status, headers: response.headers, text: await response.text(), location: response.headers.get('location') };
  }
  get csrf() {
    return this.cookies.get('ct') ?? '';
  }
  async signup(name = 'منى', email = 'mona@example.com', password = 'dawr-demo-2026') {
    await this.request('/signup');
    return this.request('/signup', { method: 'POST', form: true, body: { _csrf: this.csrf, name, email, password } });
  }
  async createFamily(payload) {
    return this.request('/api/families', { method: 'POST', headers: { 'x-csrf': this.csrf }, body: payload });
  }
}

export const sampleFamily = {
  name: 'الوالدة — ديسمبر',
  patientName: 'الحاجة زينب',
  place: 'بيتها في المنصورة',
  startsOn: '2026-12-26',
  endsOn: '2027-01-08',
  members: [{ name: 'منى', offDays: [] }, { name: 'أحمد', offDays: [] }, { name: 'هدى', offDays: [] }],
};
