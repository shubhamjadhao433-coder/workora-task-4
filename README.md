# Quote Keeper

A quote of the day and new quotes from an outside API, with a built-in fallback list when the service is down, and a searchable list of saved quotes you can copy and remove.

**Built for:** Workora Full Stack Development, Task 4 (Quote Generator with History)

## What it does

- Displays a quote of the day that stays consistent until midnight, India time (`Asia/Kolkata`)
- Fetches new random quotes from DummyJSON on the server with a 3-second timeout and automatic fallback to 30 built-in proverbs
- Saves favorite quotes with deduplication (case-, space-, and punctuation-insensitive) and supports searching and deleting them
- Copies any displayed or saved quote to the clipboard (with text-selection fallback when clipboard access is restricted)

## Start it on your computer

1. Install Node.js 22 or newer.
2. Run `npm install`.
3. Run `npm run dev` and open http://localhost:3000.
4. To verify all API endpoints, run `npm run check` in a second terminal while the server is running.
5. To clear saved quotes and the daily cache, stop the server and run `npm run reset`.

## API

| Method | Address | What it does |
|---|---|---|
| GET | /api/quotes/random | A new quote: `{ text, author, source }` |
| GET | /api/quotes/today | The quote of the day, the same until midnight in India |
| GET | /api/favorites?q= | Saved quotes, newest first. `q` searches text and author |
| POST | /api/favorites | Saves `{ text, author }`. Answers 201, 400, or 409 if already saved |
| DELETE | /api/favorites/:id | Removes a saved quote. Answers 204, or 404 |

Every error comes back as JSON: `{ "error": "what went wrong" }`.

## Deploy on Vercel

This project includes `api/index.js` and `vercel.json` so `/api/*` routes run through the Express serverless handler while static assets in `public/` are served directly. Note that on serverless hosting without an external database, `data/favorites.json` and `data/today.json` are stored in `/tmp` and reset across cold starts.