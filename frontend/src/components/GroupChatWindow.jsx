// frontend/src/components/GroupChatWindow.jsx
// Group chat window with member management panel

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { groupAPI, messageAPI } from '../api';

function normalizeGroupMessages(payload, members, currentUser) {
    const flattened = Array.isArray(payload)
        ? payload.flatMap(item => Array.isArray(item) ? item : [item])
        : [];

    return flattened
        .filter(item => item && typeof item === 'object' && (
            item.message_id !== undefined ||
            item.sender_id !== undefined ||
            item.content !== undefined
        ))
        .map(item => {
            const senderId = Number(item.sender_id);
            const sender = members.find(member => member.user_id === senderId);

            return {
                ...item,
                sender_id: senderId,
                content: item.content ?? '',
                is_deleted: Boolean(item.is_deleted),
                is_forwarded: Boolean(item.is_forwarded),
                sender_username: item.sender_username || sender?.username || currentUser.username,
                sender_avatar: item.sender_avatar || sender?.avatar_color || currentUser.avatar_color,
            };
        });
}

export default function GroupChatWindow({ group, socket, onlineUsers, onGroupChange }) {
    const { user, refreshUser } = useAuth();
    const [messages, setMessages]   = useState([]);
    const [members, setMembers]     = useState([]);
    const [allUsers, setAllUsers]   = useState([]);
    const [input, setInput]         = useState('');
    const [loading, setLoading]     = useState(false);
    const [sending, setSending]     = useState(false);
    const [error, setError]         = useState('');
    const [showMembers, setShowMembers] = useState(false);
    const [forwardMsg, setForwardMsg]   = useState(null);
    const [editingId, setEditingId]     = useState(null);
    const [editContent, setEditContent] = useState('');
    const [openMenuId, setOpenMenuId]   = useState(null);
    const bottomRef = useRef(null);

    const myRole = members.find(m => m.user_id === user.user_id)?.role;

    useEffect(() => {
        loadMessages();
        loadMembers();
        setError('');
        setForwardMsg(null);
        setEditingId(null);
        setOpenMenuId(null);
    }, [group.group_id]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    // Socket: listen for group messages
    useEffect(() => {
        if (!socket) return;
        const handler = ({ group_id, message }) => {
            if (group_id === group.group_id) {
                const [normalizedMessage] = normalizeGroupMessages([message], members, user);
                if (normalizedMessage) {
                    setMessages(prev => [...prev, normalizedMessage]);
                }
                onGroupChange?.();
            }
        };
        socket.on('receive_group_message', handler);
        return () => socket.off('receive_group_message', handler);
    }, [socket, group.group_id, members, user, onGroupChange]);

    useEffect(() => {
        const closeMenu = () => setOpenMenuId(null);
        window.addEventListener('click', closeMenu);
        return () => window.removeEventListener('click', closeMenu);
    }, []);

    const loadMessages = async () => {
        setLoading(true);
        try {
            const res = await groupAPI.getMessages(group.group_id);
            setMessages(normalizeGroupMessages(res.data, members, user));
        } catch (err) { console.error(err); }
        finally { setLoading(false); }
    };

    const loadMembers = async () => {
        try {
            const res = await groupAPI.getMembers(group.group_id);
            setMembers(res.data);
        } catch (err) { console.error(err); }
    };

    const loadAllUsers = async () => {
        try {
            const res = await messageAPI.getUsers();
            setAllUsers(res.data.filter(u => !members.some(m => m.user_id === u.user_id)));
        } catch (err) { console.error(err); }
    };

    const sendMessage = async (e) => {
        e?.preventDefault();
        const content = forwardMsg ? forwardMsg.content : input.trim();
        if (!content || sending) return;

        setSending(true);
        setError('');

        try {
            const res = await groupAPI.sendMessage(
                group.group_id, content,
                !!forwardMsg, forwardMsg?.sender_id || null
            );
            const [newMsg] = normalizeGroupMessages([res.data.data], members, user);
            if (newMsg) {
                setMessages(prev => [...prev, newMsg]);
            }
            setInput('');
            setForwardMsg(null);
            onGroupChange?.();

            // Broadcast via socket
            if (socket && newMsg) {
                const memberIds = members.map(m => m.user_id);
                socket.emit('new_group_message', {
                    group_id: group.group_id,
                    message: newMsg,
                    member_ids: memberIds,
                });
            }
        } catch (err) {
            const msg = err.response?.data?.error || 'Failed to send message';
            setError(msg);
            await refreshUser();
        } finally {
            setSending(false);
        }
    };

    const addMember = async (userId) => {
        try {
            await groupAPI.addMember(group.group_id, userId);
            await loadMembers();
            await loadAllUsers();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to add member');
        }
    };

    const removeMember = async (userId) => {
        if (!window.confirm('Remove this member?')) return;
        try {
            await groupAPI.removeMember(group.group_id, userId);
            await loadMembers();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to remove member');
        }
    };

    const handleEdit = async (messageId) => {
        if (!editContent.trim()) return;
        try {
            await messageAPI.editMessage(messageId, editContent.trim());
            setMessages(prev =>
                prev.map(m => m.message_id === messageId ? { ...m, content: editContent.trim() } : m)
            );
            setEditingId(null);
            setOpenMenuId(null);
            onGroupChange?.();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to edit');
        }
    };

    const handleDelete = async (messageId) => {
        if (!window.confirm('Delete this message?')) return;
        try {
            await messageAPI.deleteMessage(messageId);
            setMessages(prev =>
                prev.map(m => m.message_id === messageId
                    ? { ...m, is_deleted: true, content: 'This message was deleted' }
                    : m)
            );
            setEditingId(null);
            setOpenMenuId(null);
            onGroupChange?.();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to delete');
        }
    };

    const formatTime = (ts) => {
        if (!ts) return '';
        const d = new Date(ts);
        const now = new Date();
        if (now - d < 86400000) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    };

    const getInitials = (name) => name ? name.slice(0, 2).toUpperCase() : '??';

    const getAvatarColor = (userId) => {
        const member = members.find(m => m.user_id === userId);
        return member?.avatar_color || '#128C7E';
    };

    return (
        <div style={styles.wrapper}>
            {/* ── Main chat area ── */}
            <div style={styles.chatArea}>
                {/* Header */}
                <div style={styles.header}>
                    <div style={styles.headerAvatar}>
                        {getInitials(group.group_name)}
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={styles.headerName}>{group.group_name}</div>
                        <div style={styles.headerSub}>
                            {members.length} member{members.length !== 1 ? 's' : ''}
                            {' · '}{members.filter(m => onlineUsers.includes(m.user_id)).length} online
                        </div>
                    </div>
                    <button
                        style={styles.membersToggle}
                        onClick={() => { setShowMembers(!showMembers); if (!showMembers) loadAllUsers(); }}
                    >
                        {showMembers ? '✕ Close' : '👥 Members'}
                    </button>
                </div>

                {/* Messages */}
                <div style={styles.messagesArea}>
                    {loading && <div style={styles.loading}>Loading messages...</div>}

                    {!loading && messages.length === 0 && (
                        <div style={styles.emptyChat}>
                            <div style={{ fontSize: '48px', marginBottom: '12px' }}>👥</div>
                            <p>No messages yet in <strong>{group.group_name}</strong></p>
                            <p style={{ fontSize: '13px', color: '#aaa' }}>Be the first to say something!</p>
                        </div>
                    )}

                    {messages.map((msg, idx) => {
                        const isMine = msg.sender_id === user.user_id;
                        const prevMsg = idx > 0 ? messages[idx - 1] : null;
                        const showSender = !isMine && (!prevMsg || prevMsg.sender_id !== msg.sender_id);

                        return (
                            <div
                                key={msg.message_id}
                                style={{ ...styles.msgRow, justifyContent: isMine ? 'flex-end' : 'flex-start' }}
                            >
                                {!isMine && (
                                    <div style={{ ...styles.msgAvatar, background: getAvatarColor(msg.sender_id), opacity: showSender ? 1 : 0 }}>
                                        {getInitials(msg.sender_username)}
                                    </div>
                                )}
                                <div style={{ maxWidth: '65%' }}>
                                    {!isMine && showSender && (
                                        <div style={styles.senderName}>{msg.sender_username}</div>
                                    )}
                                    {msg.is_forwarded && !msg.is_deleted && (
                                        <div style={styles.forwardedLabel}>
                                            ↪ Forwarded from {msg.original_sender_username || 'someone'}
                                        </div>
                                    )}
                                    {editingId === msg.message_id ? (
                                        <div style={styles.editBox}>
                                            <input
                                                style={styles.editInput}
                                                value={editContent}
                                                onChange={e => setEditContent(e.target.value)}
                                                onKeyDown={e => e.key === 'Enter' && handleEdit(msg.message_id)}
                                                autoFocus
                                            />
                                            <div style={styles.editActions}>
                                                <button style={styles.editSaveBtn} onClick={() => handleEdit(msg.message_id)}>Save</button>
                                                <button style={styles.editCancelBtn} onClick={() => setEditingId(null)}>Cancel</button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div style={{
                                            ...styles.bubble,
                                            ...(isMine ? styles.bubbleMine : styles.bubbleTheirs),
                                            ...(msg.is_deleted ? styles.bubbleDeleted : {}),
                                        }}>
                                            <p style={styles.bubbleText}>
                                                {msg.is_deleted ? '🚫 This message was deleted' : msg.content}
                                            </p>
                                            <div style={styles.bubbleMeta}>
                                                <span style={styles.bubbleTime}>{formatTime(msg.created_at)}</span>
                                            </div>
                                        </div>
                                    )}
                                    {!msg.is_deleted && editingId !== msg.message_id && (
                                        <div style={{ ...styles.msgActions, justifyContent: isMine ? 'flex-end' : 'flex-start' }}>
                                            <button
                                                type="button"
                                                style={styles.menuTrigger}
                                                title="Message options"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setOpenMenuId(prev => prev === msg.message_id ? null : msg.message_id);
                                                }}
                                            >
                                                ⋯
                                            </button>
                                            {openMenuId === msg.message_id && (
                                                <div
                                                    style={{
                                                        ...styles.menu,
                                                        ...(isMine ? styles.menuAlignRight : styles.menuAlignLeft),
                                                    }}
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <button
                                                        style={styles.menuItem}
                                                        onClick={() => {
                                                            setForwardMsg(msg);
                                                            setOpenMenuId(null);
                                                        }}
                                                    >
                                                        ↪ Resend here
                                                    </button>
                                                    {isMine && (
                                                        <>
                                                            <button
                                                                style={styles.menuItem}
                                                                onClick={() => {
                                                                    setEditingId(msg.message_id);
                                                                    setEditContent(msg.content);
                                                                    setOpenMenuId(null);
                                                                }}
                                                            >
                                                                ✏️ Edit
                                                            </button>
                                                            <button
                                                                style={{ ...styles.menuItem, ...styles.menuItemDanger }}
                                                                onClick={() => handleDelete(msg.message_id)}
                                                            >
                                                                🗑️ Delete
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                    <div ref={bottomRef} />
                </div>

                {/* Error banner */}
                {error && (
                    <div style={styles.errorBanner}>
                        <span>{error}</span>
                        <button style={styles.errorClose} onClick={() => setError('')}>✕</button>
                    </div>
                )}

                {/* Resend preview */}
                {forwardMsg && (
                    <div style={styles.forwardPreview}>
                        <span>↪ Resending here: "{forwardMsg.content.slice(0, 40)}{forwardMsg.content.length > 40 ? '...' : ''}"</span>
                        <button style={styles.forwardCancel} onClick={() => setForwardMsg(null)}>✕</button>
                    </div>
                )}

                {/* Input */}
                <form style={styles.inputArea} onSubmit={sendMessage}>
                    <input
                        style={styles.input}
                        type="text"
                        placeholder={
                            user?.status === 'BLOCKED'
                                ? '🚫 You are blocked from sending messages'
                                : forwardMsg ? 'Press Send to resend this message here...'
                                : 'Type a group message...'
                        }
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        disabled={user?.status === 'BLOCKED' || !!forwardMsg || sending}
                    />
                    <button
                        type="submit"
                        style={{
                            ...styles.sendBtn,
                            opacity: (sending || (!input.trim() && !forwardMsg) || user?.status === 'BLOCKED') ? 0.5 : 1,
                        }}
                        disabled={sending || (!input.trim() && !forwardMsg) || user?.status === 'BLOCKED'}
                    >
                        {sending ? '⏳' : '➤'}
                    </button>
                </form>
            </div>

            {/* ── Members Panel ── */}
            {showMembers && (
                <div style={styles.membersPanel}>
                    <h3 style={styles.membersTitle}>👥 Members</h3>

                    {members.map(m => (
                        <div key={m.user_id} style={styles.memberItem}>
                            <div style={{ ...styles.memberAvatar, background: m.avatar_color || '#128C7E' }}>
                                {getInitials(m.username)}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={styles.memberName}>
                                    {m.username}
                                    {m.user_id === user.user_id && ' (You)'}
                                </div>
                                <div style={{ fontSize: '11px', color: m.role === 'ADMIN' ? '#8E44AD' : '#aaa' }}>
                                    {m.role}
                                    {' · '}{onlineUsers.includes(m.user_id) ? '🟢' : '⚫'}
                                </div>
                            </div>
                            {myRole === 'ADMIN' && m.user_id !== user.user_id && (
                                <button style={styles.removeBtn} onClick={() => removeMember(m.user_id)}>✕</button>
                            )}
                        </div>
                    ))}

                    {/* Add member (admins only) */}
                    {myRole === 'ADMIN' && allUsers.length > 0 && (
                        <div style={{ marginTop: '16px' }}>
                            <div style={styles.addMemberTitle}>Add Member</div>
                            {allUsers.slice(0, 10).map(u => (
                                <div key={u.user_id} style={styles.memberItem}>
                                    <div style={{ ...styles.memberAvatar, background: u.avatar_color || '#128C7E' }}>
                                        {getInitials(u.username)}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <div style={styles.memberName}>{u.username}</div>
                                    </div>
                                    <button style={styles.addBtn} onClick={() => addMember(u.user_id)}>+ Add</button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

const styles = {
    wrapper: { flex: 1, display: 'flex', height: '100vh', overflow: 'hidden' },
    chatArea: { flex: 1, display: 'flex', flexDirection: 'column', height: '100vh', background: '#ECE5DD' },
    header: {
        background: '#075E54', padding: '12px 20px',
        display: 'flex', alignItems: 'center', gap: '14px',
    },
    headerAvatar: {
        width: '44px', height: '44px', borderRadius: '50%',
        background: '#8E44AD', display: 'flex', alignItems: 'center',
        justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: '15px',
    },
    headerName: { color: 'white', fontWeight: 700, fontSize: '16px' },
    headerSub: { color: 'rgba(255,255,255,0.75)', fontSize: '12px', marginTop: '2px' },
    membersToggle: {
        background: 'rgba(255,255,255,0.15)', border: 'none', color: 'white',
        borderRadius: '8px', padding: '6px 12px', cursor: 'pointer',
        fontSize: '13px', fontWeight: 600, fontFamily: 'inherit',
    },
    messagesArea: { flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '4px' },
    loading: { textAlign: 'center', color: '#999', padding: '20px' },
    emptyChat: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#888', marginTop: '80px' },
    msgRow: { display: 'flex', alignItems: 'flex-end', gap: '8px', marginBottom: '2px' },
    msgAvatar: { width: '28px', height: '28px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: '10px', flexShrink: 0 },
    senderName: { fontSize: '12px', fontWeight: 600, color: '#075E54', marginBottom: '2px', paddingLeft: '4px' },
    forwardedLabel: { fontSize: '11px', color: '#888', fontStyle: 'italic', marginBottom: '2px', paddingLeft: '4px' },
    bubble: { borderRadius: '12px', padding: '8px 12px', wordBreak: 'break-word', boxShadow: '0 1px 2px rgba(0,0,0,0.12)' },
    bubbleMine: { background: '#DCF8C6', borderBottomRightRadius: '4px' },
    bubbleTheirs: { background: 'white', borderBottomLeftRadius: '4px' },
    bubbleDeleted: { background: '#f0f0f0', opacity: 0.7 },
    bubbleText: { margin: 0, fontSize: '14px', color: '#111', lineHeight: 1.5 },
    bubbleMeta: { display: 'flex', justifyContent: 'flex-end', marginTop: '4px' },
    bubbleTime: { fontSize: '11px', color: '#999' },
    msgActions: { display: 'flex', marginTop: '4px', position: 'relative' },
    menuTrigger: {
        background: 'rgba(255,255,255,0.92)', border: '1px solid #ddd',
        borderRadius: '999px', minWidth: '28px', height: '28px',
        cursor: 'pointer', fontSize: '18px', lineHeight: 1, padding: '0 8px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: '#555', boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
    },
    menu: {
        position: 'absolute', top: '34px', minWidth: '140px',
        background: 'white', borderRadius: '10px', overflow: 'hidden',
        border: '1px solid #e7e7e7', boxShadow: '0 10px 24px rgba(0,0,0,0.14)',
        zIndex: 5,
    },
    menuAlignRight: { right: 0 },
    menuAlignLeft: { left: 0 },
    menuItem: {
        width: '100%', border: 'none', background: 'white',
        padding: '10px 12px', textAlign: 'left', cursor: 'pointer',
        fontSize: '13px', color: '#222', fontFamily: 'inherit',
    },
    menuItemDanger: { color: '#C62828' },
    editBox: {
        background: 'white', borderRadius: '12px', padding: '8px 12px',
        boxShadow: '0 1px 4px rgba(0,0,0,0.15)',
    },
    editInput: {
        width: '100%', border: '1px solid #ddd', borderRadius: '6px',
        padding: '6px', fontSize: '14px', outline: 'none',
        boxSizing: 'border-box', fontFamily: 'inherit',
    },
    editActions: { display: 'flex', gap: '6px', marginTop: '6px' },
    editSaveBtn: {
        background: '#25D366', color: 'white', border: 'none',
        borderRadius: '6px', padding: '4px 12px', cursor: 'pointer',
        fontSize: '12px', fontFamily: 'inherit',
    },
    editCancelBtn: {
        background: '#eee', color: '#333', border: 'none',
        borderRadius: '6px', padding: '4px 12px', cursor: 'pointer',
        fontSize: '12px', fontFamily: 'inherit',
    },
    errorBanner: { background: '#FFEBEE', borderTop: '1px solid #FFCDD2', padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#C62828', fontSize: '13px', fontWeight: 500 },
    errorClose: { background: 'none', border: 'none', cursor: 'pointer', color: '#C62828', fontSize: '16px' },
    forwardPreview: { background: '#E3F2FD', borderTop: '1px solid #BBDEFB', padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#1565C0', fontSize: '13px' },
    forwardCancel: { background: 'none', border: 'none', cursor: 'pointer', color: '#1565C0', fontSize: '14px' },
    inputArea: { background: '#F0F0F0', padding: '12px 16px', display: 'flex', gap: '10px', alignItems: 'center', borderTop: '1px solid #ddd' },
    input: { flex: 1, border: 'none', borderRadius: '25px', padding: '10px 18px', fontSize: '15px', outline: 'none', fontFamily: 'inherit', background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' },
    sendBtn: { width: '44px', height: '44px', borderRadius: '50%', background: '#075E54', color: 'white', border: 'none', cursor: 'pointer', fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    membersPanel: { width: '280px', background: 'white', borderLeft: '1px solid #eee', padding: '16px', overflowY: 'auto' },
    membersTitle: { margin: '0 0 16px', fontSize: '16px', fontWeight: 700, color: '#075E54' },
    memberItem: { display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', borderBottom: '1px solid #f5f5f5' },
    memberAvatar: { width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: '12px', flexShrink: 0 },
    memberName: { fontSize: '14px', fontWeight: 500, color: '#111' },
    removeBtn: { background: '#FFEBEE', border: 'none', color: '#C62828', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' },
    addMemberTitle: { fontSize: '13px', fontWeight: 600, color: '#666', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' },
    addBtn: { background: '#E8F5E9', border: 'none', color: '#2E7D32', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer', fontSize: '12px', fontWeight: 600, fontFamily: 'inherit' },
};
