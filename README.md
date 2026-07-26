# 🎬 Clips Studio (VidDB)

> **AI-Powered Video Search, Programmable Reel Editing, and Social Publishing Platform**

**Clips Studio** brings AI intelligence to video collections. Powered by **VideoDB**, it indexes video transcripts and visual scenes for natural-language semantic search, compiles highlight reels with precise timeline control, and enables 1-click publishing to YouTube Shorts and Instagram Reels.

---

## 🚀 Key Features

- **🔍 Semantic Video Search**: Search video collections using natural language (e.g. *"Find clips of Harvey Specter arguing"* or *"Goal highlights"*).
- **✂️ Programmable Reel Editing**: Select multiple clips across search results and compile them into a seamless, single video reel using VideoDB's Timeline API.
- **💬 Extract Answers**: Ask complex questions about your footage and get AI-generated answers with transcript timestamp citations and playable video sources.
- **📲 Direct OAuth Social Publishing**: Authenticate with YouTube (Google OAuth 2.0) or Instagram (Meta Graph API) to publish compiled reels directly from the app.
- **🔐 Secure Token Management**: OAuth tokens are stored in local SQLite (`oauth_tokens`) with popup-based authorization flows.

---

## 🛠️ Architecture & Tech Stack

```
┌─────────────────────────────────────────────────────────────┐
│                   Frontend (Vite + React)                   │
│        SearchPage ─── ActPage ─── UploadPage ─── API        │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / CORS
┌──────────────────────────────▼──────────────────────────────┐
│                    Backend (FastAPI)                        │
│  main.py ─── videodb_tools.py ─── oauth.py ─── ontology.py  │
└──────────────────────────────┬──────────────────────────────┘
                               │
            ┌──────────────────┴──────────────────┐
            ▼                                     ▼
   VideoDB SDK (Timeline API)            SQLite DB (Ontology)
```

- **Frontend**: React, TypeScript, Vite, Zustand, Lucide Icons, Vanilla CSS
- **Backend**: Python 3.11+, FastAPI, VideoDB Python SDK, LiteLLM, SQLite3
- **OAuth Integrations**: Google Cloud Console (YouTube Data API v3), Meta for Developers (Instagram Graph API)

---

## 💻 Local Setup Guide

### Prerequisites
- **Python 3.11+** — [python.org](https://www.python.org/)
- **Node.js 18+** — [nodejs.org](https://nodejs.org/)
- **VideoDB API Key** — Get a free key at [console.videodb.io](https://console.videodb.io/)

### 1. Clone the Repository
```bash
git clone https://github.com/Yasxhwanth/Clips.git
cd Clips
```

### 2. Configure Backend Environment
```bash
cd backend
copy .env.example .env    # Windows
# cp .env.example .env    # macOS / Linux
```

Open `backend/.env` and add your API keys:
```env
VIDEODB_API_KEY=sk-...
GOOGLE_API_KEY=AIzaSy...

# Optional — for YouTube Shorts publishing
YOUTUBE_CLIENT_ID=your_client_id.apps.googleusercontent.com
YOUTUBE_CLIENT_SECRET=GOCSPX-...
YOUTUBE_REDIRECT_URI=http://localhost:8000/api/oauth/youtube/callback

# Optional — for Instagram Reels publishing
INSTAGRAM_APP_ID=your_app_id
INSTAGRAM_APP_SECRET=your_app_secret
INSTAGRAM_REDIRECT_URI=http://localhost:8000/api/oauth/instagram/callback
```

### 3. Start the Backend Server
```bash
cd backend
python -m venv .venv
# On Windows:
.venv\Scripts\activate
# On macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
python main.py
# Backend runs at http://localhost:8000
```

### 4. Start the Frontend Application
```bash
cd frontend
npm install
npm run dev
| Symptom | Fix |
|---|---|
| Backend returns 503 on `/ready` | `VIDEODB_API_KEY` is missing or wrong in `.env` |
| Upload succeeds but search returns 0 events | Video indexing may still be running — wait ~60s and retry |
| Frontend shows "Internal server error" | Check terminal running `python main.py` for the stack trace |
| CORS error in browser | Ensure `ALLOWED_ORIGINS=http://localhost:5173` in `.env` |

Open http://localhost:5173

## VideoDB API Usage (8 features)

1. `conn.upload(url=...)` — ingest footage
2. `video.index_spoken_words()` — spoken-word semantic index
3. `video.index_scenes(prompt=...)` — visual scene index (safety-focused prompt)
4. `collection.search(query)` — cross-video semantic search
5. `results.compile_shots()` — compile evidence clip reel
6. `video.get_transcript()` — causal audit trail
7. `generate_text()` — AI summary generation
8. **Ask API** — natural language Q&A over video

## Built for "Unlock the Footage" Hackathon

## Hackathon submission description

FootageOS turns archived safety walkthroughs into evidence-backed compliance actions. An operator uploads real footage, then asks a natural-language question such as “Find workers missing PPE near machinery.” VideoDB indexes both visual scenes and spoken words, searches the chosen footage, produces timestamped clips for every match, and compiles the strongest results into a single evidence reel.

The FootageAuditAgent converts those results into typed FootageEvent objects, ranks severity, and runs a consensus gate before proposing an action. Nothing is actioned automatically: a human reviewer sees the searchable evidence, model reasoning, and exact timestamps before approving or rejecting the proposal. Approval creates a timestamped incident-report artifact linked to the source evidence.

VideoDB powers ingestion, scene and transcript indexing, multimodal retrieval, per-event streams, and the cross-video evidence timeline. The result is a practical way for compliance teams to move from hours of footage to a reviewable, auditable decision in minutes.
