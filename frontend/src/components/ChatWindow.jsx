// frontend/src/components/ChatWindow.jsx
// 1-to-1 direct message chat window

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { messageAPI } from '../api';

const STATUS_COLORS = { ACTIVE: '#25D366', WARNING: '#FFC107', BLOCKED: '#DC3545' };

function normalizeDirectMessages(payload, currentUser, chatUser) {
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
            const receiverId = item.receiver_id != null
                ? Number(item.receiver_id)
                : (senderId === currentUser.user_id ? chatUser.user_id : currentUser.user_id);
            const isMine = senderId === currentUser.user_id;

            return {
                ...item,
                sender_id: senderId,
                receiver_id: receiverId,
                content: item.content ?? '',
                status: item.status || 'SENT',
                is_deleted: Boolean(item.is_deleted),
                is_forwarded: Boolean(item.is_forwarded),
                sender_username: item.sender_username || (isMine ? currentUser.username : chatUser.username),
                sender_avatar: item.sender_avatar || (isMine ? currentUser.avatar_color : chatUser.avatar_color),
                receiver_username: item.receiver_username || (isMine ? chatUser.username : currentUser.username),
            };
        });
}

export default function ChatWindow({ chatUser, socket, onlineUsers, onConversationChange }) {
    const { user, refreshUser } = useAuth();
    const [messages, setMessages]   = useState([]);
    const [input, setInput]         = useState('');
    const [loading, setLoading]     = useState(false);
    const [sending, setSending]     = useState(false);
    const [error, setError]         = useState('');
    const [editingId, setEditingId] = useState(null);
    const [editContent, setEditContent] = useState('');
    const [isTyping, setIsTyping]   = useState(false);
    const [forwardMsg, setForwardMsg] = useState(null); // message being forwarded
    const [openMenuId, setOpenMenuId] = useState(null);
    const bottomRef = useRef(null);
    const typingTimer = useRef(null);

    const isOnline = onlineUsers.includes(chatUser.user_id);

    // Load chat history whenever the selected user changes
    useEffect(() => {
        loadMessages();
        setError('');
        setEditingId(null);
        setOpenMenuId(null);
    }, [chatUser.user_id]);

    // Auto-scroll to bottom on new messages
    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    // Socket listeners
    useEffect(() => {
        if (!socket) return;

        const handleReceive = (msg) => {
            if (
                (msg.sender_id === chatUser.user_id && msg.receiver_id === user.user_id) ||
                (msg.sender_id === user.user_id && msg.receiver_id === chatUser.user_id)
            ) {
                const [normalizedMsg] = normalizeDirectMessages([msg], user, chatUser);
                if (normalizedMsg) {
                    setMessages(prev => [...prev, normalizedMsg]);
                }
                onConversationChange?.();
            }
        };

        const handleTyping = ({ user_id }) => {
            if (user_id === chatUser.user_id) setIsTyping(true);
        };
        const handleStopTyping = ({ user_id }) => {
            if (user_id === chatUser.user_id) setIsTyping(false);
        };

        socket.on('receive_message', handleReceive);
        socket.on('user_typing', handleTyping);
        socket.on('user_stop_typing', handleStopTyping);

        return () => {
            socket.off('receive_message', handleReceive);
            socket.off('user_typing', handleTyping);
            socket.off('user_stop_typing', handleStopTyping);
        };
    }, [socket, chatUser.user_id, user.user_id, onConversationChange]);

    useEffect(() => {
        const closeMenu = () => setOpenMenuId(null);
        window.addEventListener('click', closeMenu);
        return () => window.removeEventListener('click', closeMenu);
    }, []);

    const loadMessages = async () => {
        setLoading(true);
        try {
            const res = await messageAPI.getChatHistory(chatUser.user_id);
            setMessages(normalizeDirectMessages(res.data, user, chatUser));
        } catch (err) {
            console.error('Load messages error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleInputChange = (e) => {
        setInput(e.target.value);
        // Emit typing event
        if (socket) {
            socket.emit('typing', { receiver_id: chatUser.user_id });
            clearTimeout(typingTimer.current);
            typingTimer.current = setTimeout(() => {
                socket.emit('stop_typing', { receiver_id: chatUser.user_id });
            }, 1500);
        }
    };

    const sendMessage = async (e) => {
        e?.preventDefault();
        const content = forwardMsg ? forwardMsg.content : input.trim();
        if (!content || sending) return;

        setSending(true);
        setError('');

        try {
            const res = await messageAPI.sendMessage(
                chatUser.user_id,
                content,
                !!forwardMsg,
                forwardMsg?.sender_id || null
            );
            const [newMsg] = normalizeDirectMessages([res.data.data], user, chatUser);
            if (newMsg) {
                setMessages(prev => [...prev, newMsg]);
            }
            setInput('');
            setForwardMsg(null);
            onConversationChange?.();

            // Relay via socket for real-time delivery
            if (socket && newMsg) {
                socket.emit('new_message', newMsg);
            }
        } catch (err) {
            const msg = err.response?.data?.error || 'Failed to send message';
            setError(msg);
            // Refresh user state to reflect new status/strikes
            await refreshUser();
        } finally {
            setSending(false);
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
            onConversationChange?.();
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
            setOpenMenuId(null);
            onConversationChange?.();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to delete');
        }
    };

    const startForward = (msg) => {
        setForwardMsg(msg);
        setInput('');
        setOpenMenuId(null);
    };

    const formatTime = (ts) => {
        if (!ts) return '';
        return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const getInitials = (name) => name ? name.slice(0, 2).toUpperCase() : '??';

    return (
        <div style={styles.window}>
            {/* ── Chat header ── */}
            <div style={styles.header}>
                <div style={{ ...styles.headerAvatar, background: chatUser.avatar_color || '#128C7E' }}>
                    {getInitials(chatUser.username)}
                </div>
                <div>
                    <div style={styles.headerName}>{chatUser.username}</div>
                    <div style={styles.headerSub}>
                        <span style={{ color: isOnline ? '#25D366' : '#aaa' }}>
                            {isOnline ? '● Online' : '○ Offline'}
                        </span>
                        {chatUser.status && (
                            <span style={{ color: STATUS_COLORS[chatUser.status], marginLeft: '8px', fontWeight: 600 }}>
                                · {chatUser.status}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* ── Messages area ── */}
            <div style={styles.messagesArea}>
                {loading && <div style={styles.loadingMsg}>Loading messages...</div>}

                {!loading && messages.length === 0 && (
                    <div style={styles.emptyChat}>
                        <div style={{ fontSize: '48px', marginBottom: '12px' }}>👋</div>
                        <p>Say hello to <strong>{chatUser.username}</strong>!</p>
                    </div>
                )}

                {messages.map(msg => {
                    const isMine = msg.sender_id === user.user_id;
                    return (
                        <div
                            key={msg.message_id}
                            style={{ ...styles.msgRow, justifyContent: isMine ? 'flex-end' : 'flex-start' }}
                        >
                            {!isMine && (
                                <div style={{ ...styles.msgAvatar, background: chatUser.avatar_color || '#128C7E' }}>
                                    {getInitials(msg.sender_username)}
                                </div>
                            )}

                            <div style={{ maxWidth: '65%' }}>
                                {/* Forwarded label */}
                                {msg.is_forwarded && !msg.is_deleted && (
                                    <div style={styles.forwardedLabel}>
                                        ↪ Forwarded from {msg.original_sender_username || 'someone'}
                                    </div>
                                )}

                                {/* Edit mode */}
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
                                            {isMine && (
                                                <span style={{ marginLeft: '4px', color: msg.status === 'READ' ? '#34B7F1' : '#ccc' }}>
                                                    {msg.status === 'READ' ? '✓✓' : '✓'}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Actions (only on non-deleted messages) */}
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
                                                <button style={styles.menuItem} onClick={() => startForward(msg)}>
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

                {/* Typing indicator */}
                {isTyping && (
                    <div style={styles.typingIndicator}>
                        <span>{chatUser.username} is typing</span>
                        <span style={styles.typingDots}>...</span>
                    </div>
                )}

                <div ref={bottomRef} />
            </div>

            {/* ── Error banner ── */}
            {error && (
                <div style={styles.errorBanner}>
                    <span>{error}</span>
                    <button style={styles.errorClose} onClick={() => setError('')}>✕</button>
                </div>
            )}

            {/* ── Resend preview ── */}
            {forwardMsg && (
                <div style={styles.forwardPreview}>
                    <span>↪ Resending here: "{forwardMsg.content.slice(0, 40)}{forwardMsg.content.length > 40 ? '...' : ''}"</span>
                    <button style={styles.forwardCancel} onClick={() => setForwardMsg(null)}>✕</button>
                </div>
            )}

            {/* ── Input area ── */}
            <form style={styles.inputArea} onSubmit={sendMessage}>
                <input
                    style={styles.input}
                    type="text"
                    placeholder={
                        user?.status === 'BLOCKED'
                            ? '🚫 You are blocked from sending messages'
                            : forwardMsg
                            ? 'Press Send to resend this message here...'
                            : 'Type a message...'
                    }
                    value={input}
                    onChange={handleInputChange}
                    disabled={user?.status === 'BLOCKED' || !!forwardMsg || sending}
                    onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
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
    );
}

const styles = {
    window: {
        flex: 1, display: 'flex', flexDirection: 'column',
        height: '100vh', background: '#ECE5DD',
    },
    header: {
        background: '#075E54', padding: '12px 20px',
        display: 'flex', alignItems: 'center', gap: '14px',
    },
    headerAvatar: {
        width: '44px', height: '44px', borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'white', fontWeight: 700, fontSize: '15px', flexShrink: 0,
    },
    headerName: { color: 'white', fontWeight: 700, fontSize: '16px' },
    headerSub: { fontSize: '12px', marginTop: '2px' },
    messagesArea: {
        flex: 1, overflowY: 'auto', padding: '20px 16px',
        display: 'flex', flexDirection: 'column', gap: '6px',
    },
    loadingMsg: { textAlign: 'center', color: '#999', padding: '20px' },
    emptyChat: {
        flex: 1, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', color: '#888',
        marginTop: '80px',
    },
    msgRow: { display: 'flex', alignItems: 'flex-end', gap: '8px', marginBottom: '2px' },
    msgAvatar: {
        width: '28px', height: '28px', borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'white', fontWeight: 700, fontSize: '10px', flexShrink: 0,
    },
    forwardedLabel: {
        fontSize: '11px', color: '#888', fontStyle: 'italic',
        marginBottom: '2px', paddingLeft: '4px',
    },
    bubble: {
        borderRadius: '12px', padding: '8px 12px',
        maxWidth: '100%', wordBreak: 'break-word',
        boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
    },
    bubbleMine: { background: '#DCF8C6', borderBottomRightRadius: '4px' },
    bubbleTheirs: { background: 'white', borderBottomLeftRadius: '4px' },
    bubbleDeleted: { background: '#f0f0f0', opacity: 0.7 },
    bubbleText: { margin: 0, fontSize: '14px', color: '#111', lineHeight: 1.5 },
    bubbleMeta: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', marginTop: '4px', gap: '2px' },
    bubbleTime: { fontSize: '11px', color: '#999' },
    msgActions: {
        display: 'flex', marginTop: '4px', position: 'relative',
    },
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
    menuItemDanger: {
        color: '#C62828',
    },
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
    typingIndicator: {
        display: 'flex', alignItems: 'center', gap: '4px',
        color: '#666', fontSize: '13px', fontStyle: 'italic', padding: '4px 8px',
    },
    typingDots: { letterSpacing: '2px', animation: 'pulse 1s infinite' },
    errorBanner: {
        background: '#FFEBEE', borderTop: '1px solid #FFCDD2',
        padding: '10px 16px', display: 'flex',
        alignItems: 'center', justifyContent: 'space-between',
        color: '#C62828', fontSize: '13px', fontWeight: 500,
    },
    errorClose: {
        background: 'none', border: 'none', cursor: 'pointer',
        color: '#C62828', fontSize: '16px',
    },
    forwardPreview: {
        background: '#E3F2FD', borderTop: '1px solid #BBDEFB',
        padding: '8px 16px', display: 'flex',
        alignItems: 'center', justifyContent: 'space-between',
        color: '#1565C0', fontSize: '13px',
    },
    forwardCancel: {
        background: 'none', border: 'none', cursor: 'pointer',
        color: '#1565C0', fontSize: '14px',
    },
    inputArea: {
        background: '#F0F0F0', padding: '12px 16px',
        display: 'flex', gap: '10px', alignItems: 'center',
        borderTop: '1px solid #ddd',
    },
    input: {
        flex: 1, border: 'none', borderRadius: '25px',
        padding: '10px 18px', fontSize: '15px', outline: 'none',
        fontFamily: 'inherit', background: 'white',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    },
    sendBtn: {
        width: '44px', height: '44px', borderRadius: '50%',
        background: '#075E54', color: 'white', border: 'none',
        cursor: 'pointer', fontSize: '18px', display: 'flex',
        alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        transition: 'opacity 0.2s',
    },
};
