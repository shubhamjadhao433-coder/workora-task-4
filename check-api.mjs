// check-api.mjs: tests your API from the outside, the way a browser or a reviewer would.
//
//   node check-api.mjs                                   checks http://localhost:3000
//   node check-api.mjs https://your-app.onrender.com      checks your live app
//
// It needs Node.js 20 or newer and no packages. Each line says PASS or FAIL, and a FAIL says what
// came back instead. It sends real requests, so it adds test data (and removes it where your API
// lets it). You do not need to change this file.

const BASE = (process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '');
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  PASS  ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`  FAIL  ${name}`);
    console.log(`        ${err.message}`);
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function needs(value, what) {
  if (value === undefined || value === null) throw new Error(`skipped: ${what} did not work, so this cannot be tested yet`);
  return value;
}

// Send one request. body: an object (sent as JSON), a string (sent as it is) or undefined.
async function call(method, path, body, headers = {}) {
  const options = { method, headers: { ...headers }, redirect: 'manual', signal: AbortSignal.timeout(20000) };
  if (body !== undefined) {
    options.headers['Content-Type'] = options.headers['Content-Type'] || 'application/json';
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(BASE + path, options);
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text, headers: res.headers };
}

function said(r) {
  const body = r.text.length > 160 ? `${r.text.slice(0, 160)}...` : r.text;
  return `answered ${r.status}${body ? `: ${body}` : ''}`;
}

async function reachable() {
  try {
    await fetch(`${BASE}/`, { signal: AbortSignal.timeout(90000) });
    return true;
  } catch {
    console.log(`Could not reach ${BASE}`);
    console.log('Start your server first (npm run dev in the starter folder), then run this again.');
    console.log('For a live app, check the address. A sleeping free server can take a minute to wake up.');
    return false;
  }
}

// ---------------------------------------------------------------- the checks for this task
const tag = `k${Math.random().toString(36).slice(2, 8)}`;
const TEXT = `Checker quote ${tag}: small steps, every day.`;
let today;
let saved;

function isQuote(q) {
  return q && typeof q.text === 'string' && q.text.trim() !== '' && typeof q.author === 'string' && q.author.trim() !== '';
}

async function run() {
  await check('The home page loads', async () => {
    const r = await call('GET', '/');
    expect(r.status === 200, `GET / ${said(r)}`);
    expect(/<html/i.test(r.text), 'GET / did not send an HTML page');
  });

  await check('GET /api/quotes/random answers with a quote', async () => {
    const r = await call('GET', '/api/quotes/random');
    expect(r.status === 200, `GET /api/quotes/random ${said(r)}`);
    expect(isQuote(r.json), `the answer needs a non-empty text and author, got ${r.text.slice(0, 120)}`);
    expect(r.json.source === 'api' || r.json.source === 'built-in',
      `source should be "api" or "built-in", got ${JSON.stringify(r.json.source)}`);
  });

  await check("GET /api/quotes/today answers with today's date in India", async () => {
    const r = await call('GET', '/api/quotes/today');
    expect(r.status === 200, `GET /api/quotes/today ${said(r)}`);
    expect(isQuote(r.json), `the answer needs a non-empty text and author, got ${r.text.slice(0, 120)}`);
    const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    expect(r.json.date === date, `date should be ${date}, got ${JSON.stringify(r.json.date)}`);
    today = r.json;
  });

  await check('The quote of the day stays the same', async () => {
    needs(today, 'the quote of the day');
    for (let i = 0; i < 2; i++) {
      const r = await call('GET', '/api/quotes/today');
      expect(r.json && r.json.text === today.text, 'asking again gave a different quote of the day');
    }
  });

  await check('GET /api/favorites answers 200 with a list', async () => {
    const r = await call('GET', '/api/favorites');
    expect(r.status === 200 && Array.isArray(r.json), `GET /api/favorites ${said(r)}`);
  });

  await check('POST /api/favorites saves a quote (201)', async () => {
    const r = await call('POST', '/api/favorites', { text: TEXT, author: 'Workora checker' });
    expect(r.status === 201, `POST /api/favorites ${said(r)}`);
    const f = r.json || {};
    expect(typeof f.id === 'string' && f.id !== '', 'the answer needs an id');
    expect(f.text === TEXT && f.author === 'Workora checker', 'the answer should give back the text and author');
    expect(typeof f.savedAt === 'string' && !Number.isNaN(Date.parse(f.savedAt)), 'the answer needs savedAt (a date and time)');
    saved = f;
  });

  await check('The new quote comes first in GET /api/favorites', async () => {
    needs(saved, 'saving a quote');
    const r = await call('GET', '/api/favorites');
    expect(Array.isArray(r.json) && r.json[0] && r.json[0].id === saved.id, 'the newest saved quote is not first');
  });

  await check('Saving the same quote again answers 409', async () => {
    needs(saved, 'saving a quote');
    const r = await call('POST', '/api/favorites', { text: `  checker QUOTE ${tag}  small steps every day `, author: 'Someone else' });
    expect(r.status === 409, `the same words with other capitals, spaces and punctuation ${said(r)}`);
    const list = await call('GET', '/api/favorites');
    const copies = list.json.filter((f) => f.text.toLowerCase().includes(tag)).length;
    expect(copies === 1, `the quote is saved ${copies} times`);
  });

  await check('A quote with no text is refused with 400', async () => {
    const r = await call('POST', '/api/favorites', { text: '   ', author: 'Nobody' });
    expect(r.status === 400, `text of only spaces ${said(r)}`);
  });

  await check('A quote over 500 characters is refused with 400', async () => {
    const r = await call('POST', '/api/favorites', { text: 'x'.repeat(501), author: 'Nobody' });
    expect(r.status === 400, `a 501-character quote ${said(r)}`);
  });

  await check('GET /api/favorites?q= finds a saved quote by its words', async () => {
    needs(saved, 'saving a quote');
    const r = await call('GET', `/api/favorites?q=${tag.toUpperCase()}`);
    expect(r.status === 200 && Array.isArray(r.json), `GET /api/favorites?q=... ${said(r)}`);
    expect(r.json.length === 1 && r.json[0].id === saved.id, `searching for ${tag.toUpperCase()} should find just the saved quote`);
  });

  await check('DELETE /api/favorites/:id removes it (204)', async () => {
    needs(saved, 'saving a quote');
    const r = await call('DELETE', `/api/favorites/${saved.id}`);
    expect(r.status === 204, `DELETE /api/favorites/${saved.id} ${said(r)}`);
    const list = await call('GET', '/api/favorites');
    expect(!list.json.some((f) => f.id === saved.id), 'the quote is still in the list');
  });

  await check('Removing it again answers 404', async () => {
    needs(saved, 'saving a quote');
    const r = await call('DELETE', `/api/favorites/${saved.id}`);
    expect(r.status === 404, `a second DELETE ${said(r)}`);
  });

  await check('An unknown API address answers 404 with JSON', async () => {
    const r = await call('GET', '/api/this-does-not-exist');
    expect(r.status === 404, `GET /api/this-does-not-exist ${said(r)}`);
    expect(r.json !== undefined, 'the 404 answer is not JSON');
  });
}

// ---------------------------------------------------------------- run them
if (await reachable()) {
  console.log(`Checking ${BASE}\n`);
  await run();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed} of ${results.length} checks passed.`);
  if (passed === results.length) {
    console.log('Your API does everything the checker tests. Now work through the test plan in the guide.');
  }
  process.exitCode = passed === results.length ? 0 : 1;
} else {
  process.exitCode = 2;
}
