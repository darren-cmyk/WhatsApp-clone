// backend/controllers/messageController.js
// Direct-message controllers powered by stored procedures.

const {
    callProcedure,
    firstResultSet,
    firstRow,
    procedureErrorMessage,
} = require('../utils/dbHelpers');

// POST /api/messages/send
async function sendMessage(req, res) {
    const { receiver_id, content, is_forwarded, original_sender } = req.body;
    const sender_id = req.user.user_id;

    if (!receiver_id || !content) {
        return res.status(400).json({ error: 'receiver_id and content are required' });
    }

    try {
        const message = firstRow(
            await callProcedure(
                'CALL send_message(?, ?, ?, ?, ?)',
                [sender_id, receiver_id, content, !!is_forwarded, original_sender || null]
            )
        );

        // Real-time delivery only happens after the database procedure succeeds.
        const io = req.app.get('io');
        const onlineUsers = req.app.get('onlineUsers');
        const receiverSocketId = onlineUsers.get(receiver_id);

        if (io && receiverSocketId) {
            io.to(receiverSocketId).emit('receive_message', message);
        }

        return res.status(201).json({ message: 'Message sent', data: message });
    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Failed to send message');
        if (procedureMessage) {
            return res.status(403).json({
                error: procedureMessage,
                type: procedureMessage.includes('BLOCKED') ? 'BLOCKED' : 'WARNING',
            });
        }
        console.error('Send message error:', err);
        return res.status(500).json({ error: 'Failed to send message' });
    }
}

// GET /api/messages/chat/:userId
async function getChatHistory(req, res) {
    const myId = req.user.user_id;
    const otherId = Number(req.params.userId);

    try {
        const history = firstResultSet(
            await callProcedure('CALL get_chat_history(?, ?)', [myId, otherId])
        );

        // Find the chat_id from the returned history so we can mark unread rows as read.
        const chatId = history[0]?.chat_id || null;
        if (chatId) {
            await callProcedure('CALL mark_messages_as_read(?, ?)', [myId, chatId]);

            // Refresh the rows so read ticks stay accurate in the UI.
            const refreshedHistory = firstResultSet(
                await callProcedure('CALL get_chat_history(?, ?)', [myId, otherId])
            );
            return res.json(refreshedHistory);
        }

        return res.json(history);
    } catch (err) {
        console.error('Get chat history error:', err);
        return res.status(500).json({ error: 'Failed to fetch chat history' });
    }
}

// PUT /api/messages/:id
async function editMessage(req, res) {
    const { id } = req.params;
    const { content } = req.body;
    const userId = req.user.user_id;

    if (!content) {
        return res.status(400).json({ error: 'New content is required' });
    }

    try {
        const updated = firstRow(
            await callProcedure('CALL edit_message(?, ?, ?)', [id, userId, content])
        );

        return res.json({
            message: 'Message updated successfully',
            data: updated,
        });
    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Failed to edit message');
        if (procedureMessage) {
            return res.status(400).json({ error: procedureMessage });
        }
        console.error('Edit message error:', err);
        return res.status(500).json({ error: 'Failed to edit message' });
    }
}

// DELETE /api/messages/:id
async function deleteMessage(req, res) {
    const { id } = req.params;
    const userId = req.user.user_id;

    try {
        await callProcedure('CALL delete_message(?, ?)', [id, userId]);
        return res.json({ message: 'Message deleted successfully' });
    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Failed to delete message');
        if (procedureMessage) {
            return res.status(400).json({ error: procedureMessage });
        }
        console.error('Delete message error:', err);
        return res.status(500).json({ error: 'Failed to delete message' });
    }
}

// GET /api/messages/conversations
async function getConversations(req, res) {
    try {
        const conversations = firstResultSet(
            await callProcedure('CALL get_user_conversations(?)', [req.user.user_id])
        );
        return res.json(conversations);
    } catch (err) {
        console.error('Get conversations error:', err);
        return res.status(500).json({ error: 'Failed to fetch conversations' });
    }
}

// GET /api/messages/users
async function listUsers(req, res) {
    const myId = req.user.user_id;
    const searchText = req.query.q || null;

    try {
        const users = firstResultSet(
            await callProcedure('CALL search_users(?, ?)', [myId, searchText])
        );
        return res.json(users);
    } catch (err) {
        console.error('List users error:', err);
        return res.status(500).json({ error: 'Failed to fetch users' });
    }
}

module.exports = {
    sendMessage,
    getChatHistory,
    editMessage,
    deleteMessage,
    getConversations,
    listUsers,
};
