// store.js: a tiny "database" kept in one JSON file. Good for learning and small demos.
// Every change rewrites the whole file, so it is not built for many people writing at once.
// When you outgrow it, the guide shows where a real database (SQLite, PostgreSQL, MongoDB) fits in.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function resolveWritableFile(file, seed) {
  const candidates = process.env.VERCEL
    ? [path.join(os.tmpdir(), 'quote-keeper-data', path.basename(file))]
    : [file, path.join(os.tmpdir(), 'quote-keeper-data', path.basename(file))];

  for (const candidate of candidates) {
    try {
      fs.mkdirSync(path.dirname(candidate), { recursive: true });
      if (!fs.existsSync(candidate)) {
        fs.writeFileSync(candidate, JSON.stringify(seed, null, 2));
      }
      return candidate;
    } catch (err) {
      if (err && (err.code === 'EROFS' || err.code === 'EACCES' || err.code === 'EPERM')) {
        continue;
      }
      throw err;
    }
  }
  return null;
}

function createStore(file, seed = []) {
  let memoryFallback = structuredClone(seed);
  const targetFile = resolveWritableFile(file, seed);

  return {
    // Every record, read fresh from the file.
    all() {
      if (!targetFile) return structuredClone(memoryFallback);
      try {
        return JSON.parse(fs.readFileSync(targetFile, 'utf8'));
      } catch {
        return structuredClone(memoryFallback);
      }
    },
    // Replace the whole list. Writing to a temporary file first means a crash never leaves half a file.
    save(items) {
      memoryFallback = structuredClone(items);
      if (!targetFile) return;
      const tmp = `${targetFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(items, null, 2));
      fs.renameSync(tmp, targetFile);
    },
  };
}

module.exports = { createStore };
