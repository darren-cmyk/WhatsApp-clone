// backend/server.js
// Main entry point — Express + Socket.io

require('dotenv').config();
const express     = require('express');
const http        = require('http');
const { Server }  = require('socket.io');
const cors        = require('cors');
const jwt         = require('jsonwebtoken');
const db          = require('./db');

const authRoutes    = require('./routes/auth');
const messageRoutes = require('./routes/messages');
const groupRoutes   = require('./routes/groups');

const app    = express();
const server = http.createServer(app);

// ── Socket.io setup ───────────────────────────────────────────────────────────
const io = new Server(server, {
    cors: {
        origin: 'http://localhost:3000',
        methods: ['GET', 'POST']
    }
});

// Map: userId → socketId  (so we can send to a specific user)
const onlineUsers = new Map();

// Authenticate Socket connections using JWT
io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication error'));
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
        socket.user = decoded;
        next();
    } catch {
        next(new Error('Authentication error'));
    }
});

io.on('connection', (socket) => {
    const userId = socket.user.user_id;
    onlineUsers.set(userId, socket.id);
    console.log(`✅ User ${socket.user.username} connected (socket: ${socket.id})`);

    // Keep DB presence data updated for the is_user_online() function.
    db.query('CALL update_user_last_seen(?)', [userId]).catch((err) => {
        console.error('Failed to update last_seen on connect:', err.message);
    });

    // Broadcast updated online users list
    io.emit('online_users', Array.from(onlineUsers.keys()));

    // Messages are emitted from the API controller only after database success.
    // We keep these listeners as no-ops so older frontend code can still emit them.
    socket.on('new_message', () => {});
    socket.on('new_group_message', () => {});

    // ── Typing indicators ─────────────────────────────────────────────────────
    socket.on('typing', ({ receiver_id, group_id }) => {
        if (receiver_id) {
            const receiverSocketId = onlineUsers.get(receiver_id);
            if (receiverSocketId) {
                io.to(receiverSocketId).emit('user_typing', { user_id: userId });
            }
        }
    });

    socket.on('stop_typing', ({ receiver_id }) => {
        if (receiver_id) {
            const receiverSocketId = onlineUsers.get(receiver_id);
            if (receiverSocketId) {
                io.to(receiverSocketId).emit('user_stop_typing', { user_id: userId });
            }
        }
    });

    socket.on('disconnect', () => {
        onlineUsers.delete(userId);
        db.query('CALL update_user_last_seen(?)', [userId]).catch((err) => {
            console.error('Failed to update last_seen on disconnect:', err.message);
        });
        io.emit('online_users', Array.from(onlineUsers.keys()));
        console.log(`❌ User ${socket.user.username} disconnected`);
    });
});

// Make io accessible in routes (for future use)
app.set('io', io);
app.set('onlineUsers', onlineUsers);

// ── Express middleware ─────────────────────────────────────────────────────────
app.use(cors({ origin: 'http://localhost:3000', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── API Routes ─────────────────────────────────────────────────────────────────
app.use('/api/auth',     authRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/groups',   groupRoutes);

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'OK', timestamp: new Date() }));

// 404 handler
app.use((req, res) => res.status(404).json({ error: `Route ${req.path} not found` }));

// Global error handler
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// ── Start server ───────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📡 Socket.io listening on port ${PORT}`);
});
