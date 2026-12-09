// Quote Keeper: a quote of the day and new quotes from an outside quote service, plus a list of saved
// quotes you can search, copy and remove. Start it with "npm run dev", then open http://localhost:3000

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { createStore } = require('./store');

const app = express();
const PORT = process.env.PORT || 3000;

// The outside quote service (DummyJSON: free, no sign-up). It answers { id, quote, author }.
// Set QUOTES_API_URL to use another address, for example to test what happens when it is down.
const DEFAULT_QUOTES_API_URL = 'https://dummyjson.com/quotes/random';

function resolveQuotesApiUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return DEFAULT_QUOTES_API_URL;
  if (value.includes('](') || value.startsWith('[')) {
    const mdMatch = value.match(/\((https?:\/\/[^\s)]+)\)/) || value.match(/(https?:\/\/[^\s\]\)]+)/);
    return mdMatch ? mdMatch[1] : DEFAULT_QUOTES_API_URL;
  }
  return value;
}

const QUOTES_API_URL = resolveQuotesApiUrl(process.env.QUOTES_API_URL);
const TIMEOUT_MS = 3000;                     // give up on the service after 3 seconds

const BUILT_IN = require('./data/quotes.seed.json');          // used when the service does not answer
const favorites = createStore(path.join(__dirname, 'data', 'favorites.json'), []);
const daily = createStore(path.join(__dirname, 'data', 'today.json'), {});   // the quote of the day

app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Trim the ends and squeeze inner spaces (done).
function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

// The same key for texts that differ only in capitals, spaces or punctuation (done):
// textKey('Measure twice,  cut once.') === textKey('measure twice cut once')
function textKey(text) {
  return cleanText(text).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim();
}

// Today's date in India as YYYY-MM-DD, so "today" changes at midnight in India wherever the server runs (done).
function indiaDate(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

// A quote from the built-in list (done). Give it a date and the same date always gives the same quote.
function builtInQuote(date) {
  const i = date ? Math.floor(Date.parse(date) / 86400000) % BUILT_IN.length : crypto.randomInt(BUILT_IN.length);
  return { text: BUILT_IN[i].text, author: BUILT_IN[i].author, source: 'built-in' };
}

// Get one quote from the outside service with a 3-second timeout and built-in fallback.
async function fetchQuote() {
  try {
    const res = await fetch(QUOTES_API_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`the quote service answered ${res.status}`);
    const data = await res.json();
    const text = cleanText(data?.quote);
    if (!text || text.length > 500) {
      throw new Error('the quote service returned an invalid quote');
    }
    const author = cleanText(data?.author) || 'Unknown';
    return { text, author, source: 'api' };
  } catch (err) {
    console.warn(`Quote service failed (${err.message}); using built-in list.`);
    return builtInQuote();
  }
}

// GET /api/quotes/random: a new quote every time (done).
app.get('/api/quotes/random', async (req, res) => {
  res.json(await fetchQuote());
});

// GET /api/quotes/today: the same quote for everyone, all day.
app.get('/api/quotes/today', async (req, res) => {
  const date = indiaDate();
  const cached = daily.all();
  if (cached && cached.date === date && cached.text && cached.author) {
    return res.json(cached);
  }
  let quote = await fetchQuote();
  if (quote.source === 'built-in') {
    quote = builtInQuote(date);
  }
  const todayQuote = {
    date,
    text: quote.text,
    author: quote.author,
    source: quote.source,
  };
  daily.save(todayQuote);
  res.json(todayQuote);
});

// GET /api/favorites?q=words: the saved quotes, newest first. q searches the text and the author (done).
app.get('/api/favorites', (req, res) => {
  const q = cleanText(req.query.q).toLowerCase();
  const list = favorites.all()
    .filter((f) => !q || `${f.text} ${f.author}`.toLowerCase().includes(q))
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  res.json(list);
});

// POST /api/favorites: save a quote. Send { text, author }.
app.post('/api/favorites', (req, res) => {
  const text = cleanText(req.body?.text);
  const author = cleanText(req.body?.author) || 'Unknown';

  if (!text) {
    return res.status(400).json({ error: 'Quote text is required.' });
  }
  if (text.length > 500) {
    return res.status(400).json({ error: 'Quote text must be 500 characters or fewer.' });
  }
  if (author.length > 100) {
    return res.status(400).json({ error: 'Author must be 100 characters or fewer.' });
  }

  const list = favorites.all();
  const key = textKey(text);
  const existing = list.find((f) => textKey(f.text) === key);
  if (existing) {
    return res.status(409).json({ error: 'This quote is already saved.', favorite: existing });
  }

  const favorite = {
    id: crypto.randomUUID(),
    text,
    author,
    savedAt: new Date().toISOString(),
  };
  list.unshift(favorite);
  favorites.save(list);
  res.status(201).json(favorite);
});

// DELETE /api/favorites/:id: remove one saved quote.
app.delete('/api/favorites/:id', (req, res) => {
  const list = favorites.all();
  const index = list.findIndex((f) => f.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Saved quote not found.' });
  }
  list.splice(index, 1);
  favorites.save(list);
  res.status(204).end();
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'There is no API route at this address.' });
});

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Quote Keeper is running at http://0.0.0.0:${PORT}`);
  });
}

module.exports = app;
