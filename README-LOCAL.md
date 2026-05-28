Local run & development

Prerequisites
- Node.js 18+ and npm
- Docker (optional) or a local Redis server
- MongoDB Atlas connection string in `.env.local` or a local MongoDB instance

Start Redis (recommended with Docker)

```bash
# start a local Redis container
docker run -d --name veda-redis -p 6379:6379 redis:7-alpine
```

Start MongoDB (if using local MongoDB)

```bash
# local MongoDB via Docker (optional)
docker run -d --name veda-mongo -p 27017:27017 mongo:6
```

Install deps

```bash
npm install
```

Environment
- Copy `.env.local.example` to `.env.local` and set `MONGODB_URI`, `REDIS_URL`, `PORT`, and client URLs.

Start services

```bash
# Start the API server
npm run server

# In a separate terminal, start the worker to process queued jobs
npm run worker

# Start the Next.js frontend
npm run dev
```

Notes
- If `REDIS_URL` is set but the worker is not running, the server will fall back to in-memory generation so assignments still complete.
- Use `npm run typecheck` to run TypeScript checks.
- To migrate any inline base64 uploads into GridFS (when using MongoDB), run:

```bash
npx tsx server/scripts/migrate-base64-to-gridfs.ts -- --dry --verbose
# then without --dry to perform actual migration
npx tsx server/scripts/migrate-base64-to-gridfs.ts
```
