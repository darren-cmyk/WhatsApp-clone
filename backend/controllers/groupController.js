// backend/controllers/groupController.js
// Group controllers powered by stored procedures.

const {
    callProcedure,
    firstResultSet,
    firstRow,
    procedureErrorMessage,
} = require('../utils/dbHelpers');

// POST /api/groups
async function createGroup(req, res) {
    const { group_name, member_ids = [] } = req.body;
    const creatorId = req.user.user_id;

    if (!group_name) {
        return res.status(400).json({ error: 'Group name is required' });
    }

    try {
        const group = firstRow(
            await callProcedure('CALL create_group(?, ?)', [group_name, creatorId])
        );

        // Add extra members after the transactional group creation succeeds.
        for (const memberId of member_ids) {
            if (Number(memberId) !== creatorId) {
                await callProcedure('CALL add_group_member(?, ?)', [group.group_id, memberId]);
            }
        }

        return res.status(201).json({
            message: 'Group created successfully',
            group,
        });
    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Failed to create group');
        if (procedureMessage) {
            return res.status(400).json({ error: procedureMessage });
        }
        console.error('Create group error:', err);
        return res.status(500).json({ error: 'Failed to create group' });
    }
}

// GET /api/groups
async function getMyGroups(req, res) {
    try {
        const groups = firstResultSet(
            await callProcedure('CALL get_user_groups(?)', [req.user.user_id])
        );
        return res.json(groups);
    } catch (err) {
        console.error('Get groups error:', err);
        return res.status(500).json({ error: 'Failed to fetch groups' });
    }
}

// GET /api/groups/:id/members
async function getGroupMembers(req, res) {
    try {
        const members = firstResultSet(
            await callProcedure('CALL get_group_members(?)', [req.params.id])
        );
        return res.json(members);
    } catch (err) {
        console.error('Get members error:', err);
        return res.status(500).json({ error: 'Failed to fetch members' });
    }
}

// POST /api/groups/:id/members
async function addMember(req, res) {
    const { id } = req.params;
    const { user_id } = req.body;

    try {
        await callProcedure('CALL add_group_member(?, ?)', [id, user_id]);
        return res.json({ message: 'Member added successfully' });
    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Failed to add member');
        if (procedureMessage) {
            return res.status(400).json({ error: procedureMessage });
        }
        console.error('Add member error:', err);
        return res.status(500).json({ error: 'Failed to add member' });
    }
}

// DELETE /api/groups/:id/members/:userId
async function removeMember(req, res) {
    try {
        await callProcedure('CALL remove_group_member(?, ?)', [req.params.id, req.params.userId]);
        return res.json({ message: 'Member removed successfully' });
    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Failed to remove member');
        if (procedureMessage) {
            return res.status(400).json({ error: procedureMessage });
        }
        console.error('Remove member error:', err);
        return res.status(500).json({ error: 'Failed to remove member' });
    }
}

// POST /api/groups/:id/messages
async function sendGroupMessage(req, res) {
    const { id } = req.params;
    const { content, is_forwarded, original_sender } = req.body;
    const senderId = req.user.user_id;

    if (!content) {
        return res.status(400).json({ error: 'Content is required' });
    }

    try {
        const message = firstRow(
            await callProcedure(
                'CALL send_group_message(?, ?, ?, ?, ?)',
                [id, senderId, content, !!is_forwarded, original_sender || null]
            )
        );

        const io = req.app.get('io');
        const onlineUsers = req.app.get('onlineUsers');
        const members = firstResultSet(await callProcedure('CALL get_group_members(?)', [id]));

        for (const member of members) {
            if (member.user_id !== senderId) {
                const socketId = onlineUsers.get(member.user_id);
                if (io && socketId) {
                    io.to(socketId).emit('receive_group_message', {
                        group_id: Number(id),
                        message,
                    });
                }
            }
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
        console.error('Group send message error:', err);
        return res.status(500).json({ error: 'Failed to send message' });
    }
}

// GET /api/groups/:id/messages
async function getGroupMessages(req, res) {
    try {
        const messages = firstResultSet(
            await callProcedure('CALL get_group_messages(?)', [req.params.id])
        );
        return res.json(messages);
    } catch (err) {
        console.error('Get group messages error:', err);
        return res.status(500).json({ error: 'Failed to fetch group messages' });
    }
}

module.exports = {
    createGroup,
    getMyGroups,
    getGroupMembers,
    addMember,
    removeMember,
    sendGroupMessage,
    getGroupMessages,
};
