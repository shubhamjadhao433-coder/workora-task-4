// Quote Keeper in the browser: shows the quote of the day, fetches new quotes, and keeps the saved list.

const els = {
  label: document.querySelector('#quote-label'),
  text: document.querySelector('#quote-text'),
  author: document.querySelector('#quote-author'),
  source: document.querySelector('#quote-source'),
  status: document.querySelector('#status'),
  newBtn: document.querySelector('#new-quote'),
  saveBtn: document.querySelector('#save-quote'),
  copyBtn: document.querySelector('#copy-quote'),
  search: document.querySelector('#search'),
  list: document.querySelector('#saved-list'),
  count: document.querySelector('#saved-count'),
  empty: document.querySelector('#empty'),
};

let current = null;                        // the quote on screen: { text, author, source }

function say(message) {
  els.status.textContent = message;
}

// Show one quote in the big card (done).
function showQuote(quote, label) {
  current = quote;
  els.label.textContent = label;
  els.text.textContent = quote.text;
  els.author.textContent = quote.author;
  els.source.textContent = quote.source === 'api' ? 'From the quote service' : 'From the built-in list';
}

// A new random quote (done).
async function newQuote() {
  els.newBtn.disabled = true;
  try {
    const res = await fetch('/api/quotes/random');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
    showQuote(data, 'Random quote');
    say('');
  } catch (err) {
    say(`Could not get a quote: ${err.message}`);
  } finally {
    els.newBtn.disabled = false;
  }
}

// The quote of the day (done).
async function loadToday() {
  try {
    const res = await fetch('/api/quotes/today');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    const day = new Date(`${data.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
    showQuote(data, `Quote of the day, ${day}`);
  } catch {
    await newQuote();
  }
}

// Load the saved quotes, filtered by the search box, and draw them (done).
async function loadSaved() {
  const q = els.search.value.trim();
  try {
    const res = await fetch(q ? `/api/favorites?q=${encodeURIComponent(q)}` : '/api/favorites');
    const list = await res.json();
    if (!res.ok) throw new Error(list.error);
    renderSaved(list, q);
  } catch {
    say('Could not load your saved quotes.');
  }
}

function renderSaved(list, q) {
  els.count.textContent = list.length ? `(${list.length})` : '';
  els.empty.hidden = list.length > 0;
  els.empty.textContent = q ? `No saved quotes match "${q}".` : 'Nothing saved yet. Press Save on a quote you like.';
  els.list.replaceChildren(...list.map((f) => {
    const li = document.createElement('li');
    li.className = 'saved-item';
    li.dataset.id = f.id;
    const text = document.createElement('p');
    text.className = 'saved-text';
    text.textContent = f.text;
    const meta = document.createElement('p');
    meta.className = 'saved-meta';
    const author = document.createElement('span');
    author.className = 'saved-author';
    author.textContent = f.author;
    const when = document.createElement('span');
    when.textContent = `Saved ${new Date(f.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    meta.append(author, when);
    const tools = document.createElement('div');
    tools.className = 'saved-tools';
    for (const [action, label] of [['copy', 'Copy'], ['remove', 'Remove']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `link ${action}`;
      button.dataset.action = action;
      button.textContent = label;
      tools.append(button);
    }
    li.append(text, meta, tools);
    return li;
  }));
}

// Save the quote on screen.
els.saveBtn.addEventListener('click', async () => {
  if (!current) return;
  els.saveBtn.disabled = true;
  try {
    const res = await fetch('/api/favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: current.text, author: current.author }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 201) {
      say('Saved.');
      await loadSaved();
    } else if (res.status === 409) {
      say('You have already saved this quote.');
    } else {
      say(data.error || `Could not save this quote (${res.status}).`);
    }
  } catch {
    say('Could not save this quote. Please try again.');
  } finally {
    els.saveBtn.disabled = false;
  }
});

// Copy a quote to the clipboard, falling back to selecting the element on the page.
async function copyQuote(text, author, element) {
  const line = `"${text}" - ${author}`;
  try {
    await navigator.clipboard.writeText(line);
    say('Copied.');
  } catch {
    if (element) {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    say('Press Ctrl + C to copy.');
  }
}

els.newBtn.addEventListener('click', newQuote);
els.copyBtn.addEventListener('click', () => {
  if (current) copyQuote(current.text, current.author, els.text);
});

// Copy and Remove in the saved list: one listener for every button (done).
els.list.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const item = button.closest('.saved-item');
  const text = item.querySelector('.saved-text');
  if (button.dataset.action === 'copy') {
    copyQuote(text.textContent, item.querySelector('.saved-author').textContent, text);
    return;
  }
  button.disabled = true;
  try {
    const res = await fetch(`/api/favorites/${encodeURIComponent(item.dataset.id)}`, { method: 'DELETE' });
    if (res.status !== 204 && res.status !== 404) throw new Error(String(res.status));
    say('Removed from your saved quotes.');
    loadSaved();
  } catch {
    button.disabled = false;
    say('Could not remove it. Please try again.');
  }
});

// Search as you type, waiting until typing pauses for a quarter of a second (done).
let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadSaved, 250);
});

loadToday();
loadSaved();
