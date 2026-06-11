// backend/routes/messages.js
const express = require('express');
const router  = express.Router();
const auth    = require('../middleware/auth');
const {
    sendMessage, getChatHistory, editMessage,
    deleteMessage, getConversations, listUsers
} = require('../controllers/messageController');

// All message routes require authentication
router.use(auth);

router.get('/users',          listUsers);          // GET  /api/messages/users
router.get('/conversations',  getConversations);   // GET  /api/messages/conversations
router.post('/send',          sendMessage);        // POST /api/messages/send
router.get('/chat/:userId',   getChatHistory);     // GET  /api/messages/chat/:userId
router.put('/:id',            editMessage);        // PUT  /api/messages/:id
router.delete('/:id',         deleteMessage);      // DELETE /api/messages/:id

module.exports = router;
