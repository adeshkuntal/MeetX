# MeetX — Video Meetings Reimagined

A SaaS-grade video meeting platform with full WebRTC support across different networks.

## Project Structure

```
MeetX/
├── backend/          ← Express + Socket.IO + MongoDB
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── server.js
│   └── .env
└── frontend/         ← React + Vite + Tailwind CSS
    ├── src/
    │   ├── context/
    │   ├── pages/
    │   └── ...
    └── ...
```

## Features

- 🎥 Multi-participant video meetings (WebRTC mesh)
- 🌐 Works across different networks (STUN + TURN)
- 💬 Real-time in-meeting chat
- 🖥️ Screen sharing
- 🔇 Mute/unmute audio & video
- 👥 Participants panel
- 🔐 JWT authentication
- ✨ Dark, modern UI (React + Tailwind CSS)

## How to Run

### Backend

```bash
cd backend
npm install
# Edit .env with your MongoDB URI and JWT secret
npm run dev
# Runs on http://localhost:4000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# Runs on http://localhost:5173
```

## How cross-network video works

Your original project used WebSockets only for signaling, but actual video/audio streams require WebRTC peer-to-peer connections.

**WebRTC with STUN/TURN:**
- **STUN** (Google's free servers) — lets peers discover their public IP → works ~80% of the time
- **TURN** (Open Relay Project free server) — relays media when direct P2P fails (corporate/university networks)
- **ICE** automatically tries all paths and picks the best one

The signaling flow:
1. User A joins → emits `join-room`
2. Server sends A the list of existing participants
3. A creates `RTCPeerConnection` for each existing user and sends `offer`
4. Each existing user receives the offer, creates answer, sends it back
5. ICE candidates are exchanged via Socket.IO
6. Video/audio flows P2P (or via TURN if needed)

## Environment Variables (backend/.env)

```
PORT=4000
MONGO_URI=your_mongodb_uri
JWT_SECRET=your_secret
CLIENT_URL=http://localhost:5173
```

## For Production

Replace the free TURN server with your own (coturn on a VPS) or use:
- **Metered.ca** — free tier TURN
- **Twilio NTS** — paid, highly reliable
- **Xirsys** — paid, reliable
