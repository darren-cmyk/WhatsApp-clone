# 💬 ChatApp - WhatsApp Clone ( Database Management System Course Project )

A full-stack WhatsApp-like messaging application built with **React**, **Node.js/Express**, **MySQL**, and **Socket.io**.

The distinguishing feature: **all content moderation is handled entirely inside MySQL using a BEFORE INSERT trigger** — no backend code involved in moderation logic.

---

## 🏗️ Project Structure

```
whatsapp-clone/
├── database/
│   └── schema.sql            ← All CREATE TABLE + Trigger + Seed data
├── backend/
│   ├── server.js             ← Express + Socket.io entry point
│   ├── db.js                 ← MySQL connection pool
│   ├── .env.example          ← Copy to .env with your credentials
│   ├── package.json
│   ├── middleware/
│   │   └── auth.js           ← JWT verification middleware
│   ├── controllers/
│   │   ├── authController.js     ← register, login, getMe
│   │   ├── messageController.js  ← send, edit, delete, history
│   │   └── groupController.js    ← groups + group messages
│   └── routes/
│       ├── auth.js
│       ├── messages.js
│       └── groups.js
└── frontend/
    ├── public/
    │   └── index.html
    ├── package.json
    └── src/
        ├── index.js              ← React root
        ├── index.css             ← Global styles
        ├── App.js                ← Root component + Socket.io
        ├── api/
        │   └── index.js          ← Axios API wrappers
        ├── context/
        │   └── AuthContext.js    ← Global auth state
        └── components/
            ├── AuthPage.jsx          ← Login + Register
            ├── Sidebar.jsx           ← Conversations + Groups + Search
            ├── ChatWindow.jsx        ← 1-to-1 direct messages
            ├── GroupChatWindow.jsx   ← Group messages + member mgmt
            ├── CreateGroupModal.jsx  ← Create group dialog
            └── WelcomeScreen.jsx     ← Default empty state
```

---

## 🗄️ Database Schema

| Table          | Purpose                                      |
|----------------|----------------------------------------------|
| `Users`        | Registered users with status & strike_count  |
| `Groups`       | Chat groups                                  |
| `GroupMembers` | Many-to-many: users ↔ groups                |
| `Messages`     | All messages (direct + group) in one table   |
| `RestrictedWords` | Banned words for auto-moderation          |
| `Logs`         | Audit trail of every moderation action       |

### 🔥 The Trigger (Critical Feature)

```sql
BEFORE INSERT ON Messages FOR EACH ROW
-- 1. Block BLOCKED users immediately
-- 2. Scan content against RestrictedWords cursor
-- 3. If match found:
--    a. INCREMENT strike_count
--    b. UPDATE status (WARNING @ 1-2, BLOCKED @ 3)
--    c. INSERT into Logs
--    d. SIGNAL SQLSTATE '45000' ← aborts the INSERT
-- 4. If clean → INSERT proceeds normally
```

**The backend just catches the MySQL SIGNAL error and returns it to the frontend. No moderation logic exists in Node.js.**

---

## 🚀 Setup & Run Instructions

### Prerequisites

- **Node.js** v16+ → https://nodejs.org
- **MySQL** 8.0+ → https://dev.mysql.com/downloads/
- **npm** (comes with Node.js)

---

### Step 1: Setup the Database

1. Open MySQL client (Workbench, CLI, DBeaver, etc.)

2. Run the schema file:
```bash
mysql -u root -p < database/schema.sql
```

Or paste the contents of `database/schema.sql` directly into your MySQL client.

This will:
- Create the `whatsapp_clone` database
- Create all 6 tables with foreign keys and constraints
- Create the `before_message_insert` trigger
- Seed initial restricted words: `spam`, `scam`, `abuse`, `hate`, `badword`

3. Verify:
```sql
USE whatsapp_clone;
SHOW TABLES;
SHOW TRIGGERS;
SELECT * FROM RestrictedWords;
```

---

### Step 2: Configure the Backend

```bash
cd backend
cp .env.example .env
```

Edit `.env` with your MySQL credentials:
```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password_here
DB_NAME=whatsapp_clone
JWT_SECRET=change_this_to_a_long_random_string
PORT=5000
```

---

### Step 3: Install & Start the Backend

```bash
cd backend
npm install
npm start
# Or for development with auto-reload:
npm run dev
```

You should see:
```
✅ MySQL connected successfully
🚀 Server running on http://localhost:5000
📡 Socket.io listening on port 5000
```

---

### Step 4: Install & Start the Frontend

Open a **new terminal**:

```bash
cd frontend
npm install
npm start
```

React will open at **http://localhost:3000**

---

## 🎮 How to Use

### Register & Login
1. Open http://localhost:3000
2. Click "Register" and create two test accounts (open two browser tabs)
3. Login with each account in a separate tab

### Test Direct Messaging
1. Click "🔍 People" tab in the sidebar
2. Click on a user to start a chat
3. Send messages — they appear in real-time via Socket.io

### Test the Moderation Trigger ⚡
Send any message containing: **spam**, **scam**, **abuse**, **hate**, or **badword**

Expected behavior:
- **1st offense** → Message blocked, status → `WARNING`, strike 1/3
- **2nd offense** → Message blocked, status → `WARNING`, strike 2/3
- **3rd offense** → Message blocked, status → `BLOCKED`, can't send any more messages

The trigger runs **inside MySQL** — check the `Logs` table to see the audit trail:
```sql
SELECT * FROM Logs ORDER BY created_at DESC;
SELECT username, strike_count, status FROM Users;
```

### Test Groups
1. Click "👥 Groups" tab → "+ New Group"
2. Name the group, select members, click Create
3. Click "👥 Members" in the group chat to manage members

### Message Features
- **Edit**: Click ✏️ on your own messages
- **Delete**: Click 🗑️ on your own messages (soft delete)
- **Forward**: Click ↪ on any message → sends to current chat with forwarded flag
- **Read receipts**: ✓ (sent) / ✓✓ blue (read)

---

## 🔌 API Reference

### Auth
| Method | Endpoint             | Description        |
|--------|---------------------|--------------------|
| POST   | /api/auth/register  | Register new user  |
| POST   | /api/auth/login     | Login              |
| GET    | /api/auth/me        | Get current user   |

### Messages
| Method | Endpoint                    | Description              |
|--------|-----------------------------|--------------------------|
| GET    | /api/messages/users         | Search all users         |
| GET    | /api/messages/conversations | Get conversation list    |
| POST   | /api/messages/send          | Send a direct message    |
| GET    | /api/messages/chat/:userId  | Get chat history         |
| PUT    | /api/messages/:id           | Edit a message           |
| DELETE | /api/messages/:id           | Delete a message         |

### Groups
| Method | Endpoint                          | Description           |
|--------|-----------------------------------|-----------------------|
| POST   | /api/groups                       | Create group          |
| GET    | /api/groups                       | Get my groups         |
| GET    | /api/groups/:id/members           | Get group members     |
| POST   | /api/groups/:id/members           | Add member (admin)    |
| DELETE | /api/groups/:id/members/:userId   | Remove member         |
| POST   | /api/groups/:id/messages          | Send group message    |
| GET    | /api/groups/:id/messages          | Get group messages    |

---

## 🧠 Database Concepts Demonstrated

| Concept              | Where Used                                          |
|----------------------|-----------------------------------------------------|
| Primary Keys         | Every table has `AUTO_INCREMENT PRIMARY KEY`        |
| Foreign Keys         | Messages → Users, GroupMembers → Groups & Users     |
| UNIQUE constraints   | `username`, `(group_id, user_id)` in GroupMembers   |
| CHECK constraints    | `strike_count >= 0`, message target XOR             |
| ENUM types           | `status`, `role`, `message status`                  |
| Triggers             | `before_message_insert` on Messages                 |
| Cursors              | Iterating RestrictedWords inside the trigger        |
| Transactions         | Group creation (group + members atomically)         |
| Window Functions     | ROW_NUMBER() for latest message per conversation    |
| Indexes              | Implicit on FK columns, UNIQUE constraints          |

---

## 🔧 Add More Restricted Words

```sql
USE whatsapp_clone;
INSERT INTO RestrictedWords (word) VALUES ('yourword');
```

The trigger picks it up immediately — no restart needed.

---

## ⚠️ Troubleshooting

**"MySQL connection failed"**
→ Check your `.env` credentials. Make sure MySQL service is running.

**"Port 3000 already in use"**
→ `PORT=3001 npm start` in the frontend directory.

**Trigger not working**
→ Verify with `SHOW TRIGGERS LIKE 'Messages'\G` in MySQL.
→ Make sure you ran the full `schema.sql` (including the `DELIMITER $$` block).

**CORS errors in browser**
→ Ensure backend runs on port 5000 and frontend on 3000.

---

## 📦 Tech Stack Summary

| Layer      | Technology       |
|------------|------------------|
| Frontend   | React 18, Axios, Socket.io-client |
| Backend    | Node.js, Express, Socket.io       |
| Database   | MySQL 8.0+, mysql2/promise        |
| Auth       | JWT (jsonwebtoken), bcryptjs      |
| Real-time  | Socket.io (WebSocket)             |
