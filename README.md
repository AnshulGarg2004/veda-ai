# Assessment Generation App

## Overview

A modern web application for teachers to create, manage, and generate question‑paper assignments using AI‑powered generation. Features include:
- **Dashboard** showing total assignments and subjects.
- **Groups** and **Library** placeholders (displaying counts).
- **Secure authentication** via Firebase.
- **Real‑time job updates** with Socket.io.
- **PDF generation** and optional upload handling.
- **Queue processing** with BullMQ and Redis.

## Tech Stack

- **Frontend**: React (Next.js optional), Zustand for state management, Tailwind‑free vanilla CSS, Lucide icons.
- **Backend**: Node.js, Express, MongoDB, Redis, BullMQ, Socket.io.
- **AI**: Groq API for structured question generation.
- **Authentication**: Firebase Admin SDK (replace insecure `x-firebase-uid` header).

## Getting Started

### Prerequisites

- Node.js (>=18)
- npm
- MongoDB instance
- Redis server
- Firebase service‑account JSON file (for admin SDK)

### Installation

```bash
# Clone repository (already in your workspace)
cd C:/Users/aksha/Documents/anshul3
npm install
```

### Environment Variables

Create a `.env` file based on `.env.example`:

```
# Server
PORT=4000
MONGODB_URI=mongodb://localhost:27017/assessment
REDIS_URL=redis://localhost:6379
REQUIRE_STACK=true

# Groq API
GROQ_API_KEY=your-groq-key
GROQ_MODEL=llama-3.3-70b-versatile

# Firebase
GOOGLE_APPLICATION_CREDENTIALS=./serviceAccount.json
```

### Running the App

```bash
npm run dev   # Starts Express API + Vite/Next dev server
```

Open `http://localhost:3000` (or the port configured for the front‑end) in a browser.

## Development

- **State management**: All UI views are stored in `store/assessment-store.ts` via a `view` union type (`home`, `groups`, `library`, `settings`, `list`, `create`, `paper`).
- **Navigation**: Controlled by `components/shell.tsx`. Adding new pages only requires a new view case and a component.
- **PDF Upload Freeze Fix**: The base64 conversion is now off‑loaded to a Web Worker (`public/pdfWorker.js`).
- **Socket.io Broadcast**: Updated to use per‑user rooms (`room_{uid}`) to avoid global broadcasts.
- **Firebase JWT Verification**: Replace the insecure header with proper token verification in `server/index.ts` using the Firebase Admin SDK.

### Adding New Features
1. Add a new view type to `assessment-store.ts`.
2. Create a component and import it in `app/page.tsx`.
3. Extend navigation logic in `components/shell.tsx` if needed.

## Testing & Linting

```bash
npm run lint          # ESLint + Prettier
npm run test          # (if test scripts are added)
npm run typecheck     # TypeScript compile check
```

## Deployment

1. Build the front‑end:
   ```bash
   npm run build
   ```
2. Deploy the `server` folder to a Node.js hosting environment (e.g., Vercel, Railway, Render). Ensure environment variables are set.
3. Serve static assets (if using Vite) from the `dist` folder.

## Contributing

- Fork the repository.
- Create feature branches.
- Follow the existing linting and formatting rules.
- Submit a Pull Request with descriptive commit messages.

## License

MIT © 2026 Akshat Bajpai
