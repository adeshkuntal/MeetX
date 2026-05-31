const express = require("express");
const dotenv = require("dotenv");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

dotenv.config();
connectDB();

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Middleware
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:5173",
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// API Routes
app.use("/api/auth", authRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "MeetX Server Running" });
});

// ─────────────────────────────────────────────────────────────────────────────
// Socket.IO — Multi-user WebRTC signaling
// Each room maintains a map of socketId → { username, socketId }
// ─────────────────────────────────────────────────────────────────────────────
const rooms = new Map(); // roomId → Map<socketId, { username, socketId }>

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  // ── Join Room ──────────────────────────────────────────────────────────────
  socket.on("join-room", ({ roomId, username }) => {
    socket.join(roomId);
    socket.roomId = roomId;
    socket.username = username || `User-${socket.id.substring(0, 5)}`;

    // Track participants
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Map());
    }
    const room = rooms.get(roomId);
    room.set(socket.id, { username: socket.username, socketId: socket.id });

    console.log(`${socket.username} joined room ${roomId} (${room.size} participants)`);

    // Tell the new user about everyone already in the room
    const existingParticipants = Array.from(room.values()).filter(p => p.socketId !== socket.id);
    socket.emit("existing-participants", existingParticipants);

    // Tell everyone else that this user joined
    socket.to(roomId).emit("user-joined", {
      socketId: socket.id,
      username: socket.username,
    });

    // Broadcast updated participant list to everyone in room
    io.to(roomId).emit("participants-updated", Array.from(room.values()));
  });

  // ── WebRTC Signaling ───────────────────────────────────────────────────────
  socket.on("offer", ({ to, offer }) => {
    socket.to(to).emit("offer", {
      from: socket.id,
      username: socket.username,
      offer,
    });
  });

  socket.on("answer", ({ to, answer }) => {
    socket.to(to).emit("answer", {
      from: socket.id,
      username: socket.username,
      answer,
    });
  });

  socket.on("ice-candidate", ({ to, candidate }) => {
    socket.to(to).emit("ice-candidate", {
      from: socket.id,
      candidate,
    });
  });

  // ── Chat ───────────────────────────────────────────────────────────────────
  socket.on("chat-message", ({ roomId, message }) => {
    const timestamp = new Date().toISOString();
    io.to(roomId).emit("chat-message", {
      from: socket.id,
      username: socket.username,
      message,
      timestamp,
    });
  });

  // ── Media State ────────────────────────────────────────────────────────────
  socket.on("media-state", ({ roomId, video, audio }) => {
    socket.to(roomId).emit("media-state-changed", {
      socketId: socket.id,
      video,
      audio,
    });
  });

  // ── Disconnect ─────────────────────────────────────────────────────────────
  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
    const roomId = socket.roomId;
    if (roomId && rooms.has(roomId)) {
      const room = rooms.get(roomId);
      room.delete(socket.id);
      if (room.size === 0) {
        rooms.delete(roomId);
      } else {
        socket.to(roomId).emit("user-left", {
          socketId: socket.id,
          username: socket.username,
        });
        io.to(roomId).emit("participants-updated", Array.from(room.values()));
      }
    }
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`🚀 MeetX Server running on port ${PORT}`);
});
