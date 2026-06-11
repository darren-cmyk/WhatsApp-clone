// backend/routes/groups.js
const express = require('express');
const router  = express.Router();
const auth    = require('../middleware/auth');
const {
    createGroup, getMyGroups, getGroupMembers,
    addMember, removeMember,
    sendGroupMessage, getGroupMessages
} = require('../controllers/groupController');

router.use(auth);

router.post('/',                      createGroup);        // POST   /api/groups
router.get('/',                       getMyGroups);        // GET    /api/groups
router.get('/:id/members',            getGroupMembers);    // GET    /api/groups/:id/members
router.post('/:id/members',           addMember);          // POST   /api/groups/:id/members
router.delete('/:id/members/:userId', removeMember);       // DELETE /api/groups/:id/members/:userId
router.post('/:id/messages',          sendGroupMessage);   // POST   /api/groups/:id/messages
router.get('/:id/messages',           getGroupMessages);   // GET    /api/groups/:id/messages

module.exports = router;
