// frontend/src/components/Sidebar.jsx
// Left panel: user info, search, conversations list, groups list

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { messageAPI, groupAPI } from '../api';

const STATUS_COLORS = { ACTIVE: '#25D366', WARNING: '#FFC107', BLOCKED: '#DC3545' };
const STATUS_ICONS  = { ACTIVE: '✅', WARNING: '⚠️', BLOCKED: '🚫' };

export default function Sidebar({ onSelectChat, onSelectGroup, onCreateGroup, selectedChat, selectedGroup, chatRefreshToken, groupRefreshToken }) {
    const { user, logout } = useAuth();
    const [tab, setTab]                 = useState('chats'); // 'chats' | 'groups' | 'people'
    const [conversations, setConversations] = useState([]);
    const [groups, setGroups]           = useState([]);
    const [allUsers, setAllUsers]       = useState([]);
    const [search, setSearch]           = useState('');
    const [loading, setLoading]         = useState(false);

    // Load conversations when tab is 'chats'
    useEffect(() => {
        if (tab === 'chats') loadConversations();
        if (tab === 'groups') loadGroups();
        if (tab === 'people') loadUsers();
    }, [tab]);

    useEffect(() => {
        if (tab === 'chats') {
            loadConversations();
        }
    }, [chatRefreshToken, tab]);

    useEffect(() => {
        if (tab === 'groups') {
            loadGroups();
        }
    }, [groupRefreshToken, tab]);

    const loadConversations = async () => {
        setLoading(true);
        try {
            const res = await messageAPI.getConversations();
            setConversations(res.data);
        } catch (err) {
            console.error(err);
        } finally { setLoading(false); }
    };

    const loadGroups = async () => {
        setLoading(true);
        try {
            const res = await groupAPI.getMyGroups();
            setGroups(res.data);
        } catch (err) {
            console.error(err);
        } finally { setLoading(false); }
    };

    const loadUsers = async () => {
        setLoading(true);
        try {
            const res = await messageAPI.getUsers(search);
            setAllUsers(res.data);
        } catch (err) {
            console.error(err);
        } finally { setLoading(false); }
    };

    // Search when typing in people tab
    useEffect(() => {
        if (tab === 'people') {
            const t = setTimeout(loadUsers, 300);
            return () => clearTimeout(t);
        }
    }, [search, tab]);

    const formatTime = (ts) => {
        if (!ts) return '';
        const d = new Date(ts);
        const now = new Date();
        const diff = now - d;
        if (diff < 60000) return 'now';
        if (diff < 3600000) return `${Math.floor(diff/60000)}m`;
        if (diff < 86400000) return d.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
        return d.toLocaleDateString([], { month:'short', day:'numeric' });
    };

    const getInitials = (name) => name ? name.slice(0, 2).toUpperCase() : '??';

    return (
        <div style={styles.sidebar}>
            {/* ── Header ── */}
            <div style={styles.header}>
                <div style={styles.headerUser}>
                    <div style={{ ...styles.avatar, background: user?.avatar_color || '#25D366' }}>
                        {getInitials(user?.username)}
                    </div>
                    <div>
                        <div style={styles.headerUsername}>{user?.username}</div>
                        <div style={{ ...styles.statusBadge, color: STATUS_COLORS[user?.status || 'ACTIVE'] }}>
                            {STATUS_ICONS[user?.status || 'ACTIVE']} {user?.status}
                            {user?.strike_count > 0 && ` · ${user.strike_count} strike${user.strike_count > 1 ? 's' : ''}`}
                        </div>
                    </div>
                </div>
                <button style={styles.logoutBtn} onClick={logout} title="Logout">⏻</button>
            </div>

            {/* ── Tab bar ── */}
            <div style={styles.tabs}>
                {['chats','groups','people'].map(t => (
                    <button
                        key={t}
                        style={{ ...styles.tabBtn, ...(tab === t ? styles.tabActive : {}) }}
                        onClick={() => setTab(t)}
                    >
                        {t === 'chats' ? '💬 Chats' : t === 'groups' ? '👥 Groups' : '🔍 People'}
                    </button>
                ))}
            </div>

            {/* ── Search bar (for people tab) ── */}
            {tab === 'people' && (
                <div style={styles.searchBox}>
                    <input
                        style={styles.searchInput}
                        placeholder="Search users..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />
                </div>
            )}

            {/* ── Create group button ── */}
            {tab === 'groups' && (
                <button style={styles.createGroupBtn} onClick={onCreateGroup}>
                    + New Group
                </button>
            )}

            {/* ── List ── */}
            <div style={styles.list}>
                {loading && <div style={styles.loading}>Loading...</div>}

                {/* Chats list */}
                {tab === 'chats' && !loading && conversations.map(conv => (
                    <div
                        key={conv.user_id}
                        style={{
                            ...styles.item,
                            ...(selectedChat?.user_id === conv.user_id ? styles.itemActive : {})
                        }}
                        onClick={() => onSelectChat(conv)}
                    >
                        <div style={{ ...styles.avatar, background: conv.avatar_color || '#128C7E', flexShrink: 0 }}>
                            {getInitials(conv.username)}
                        </div>
                        <div style={styles.itemInfo}>
                            <div style={styles.itemHeader}>
                                <span style={styles.itemName}>{conv.username}</span>
                                <span style={styles.itemTime}>{formatTime(conv.last_message_time)}</span>
                            </div>
                            <div style={styles.itemPreview}>
                                <span style={styles.previewText}>
                                    {conv.last_message ? conv.last_message.slice(0, 35) + (conv.last_message.length > 35 ? '...' : '') : 'No messages yet'}
                                </span>
                                {conv.unread_count > 0 && (
                                    <span style={styles.unreadBadge}>{conv.unread_count}</span>
                                )}
                            </div>
                        </div>
                    </div>
                ))}

                {/* Groups list */}
                {tab === 'groups' && !loading && groups.map(g => (
                    <div
                        key={g.group_id}
                        style={{
                            ...styles.item,
                            ...(selectedGroup?.group_id === g.group_id ? styles.itemActive : {})
                        }}
                        onClick={() => onSelectGroup(g)}
                    >
                        <div style={{ ...styles.avatar, background: '#8E44AD', flexShrink: 0 }}>
                            {getInitials(g.group_name)}
                        </div>
                        <div style={styles.itemInfo}>
                            <div style={styles.itemHeader}>
                                <span style={styles.itemName}>{g.group_name}</span>
                                <span style={styles.itemTime}>{formatTime(g.last_message_time)}</span>
                            </div>
                            <div style={styles.itemPreview}>
                                <span style={styles.previewText}>
                                    {g.last_message || `${g.member_count} members`}
                                </span>
                                {g.my_role === 'ADMIN' && <span style={styles.adminBadge}>ADMIN</span>}
                            </div>
                        </div>
                    </div>
                ))}

                {/* People list */}
                {tab === 'people' && !loading && allUsers.map(u => (
                    <div
                        key={u.user_id}
                        style={{ ...styles.item, ...(selectedChat?.user_id === u.user_id ? styles.itemActive : {}) }}
                        onClick={() => { onSelectChat(u); setTab('chats'); }}
                    >
                        <div style={{ ...styles.avatar, background: u.avatar_color || '#128C7E', flexShrink: 0 }}>
                            {getInitials(u.username)}
                        </div>
                        <div style={styles.itemInfo}>
                            <div style={styles.itemHeader}>
                                <span style={styles.itemName}>{u.username}</span>
                                <span style={{ color: STATUS_COLORS[u.status], fontSize: '11px', fontWeight: 600 }}>
                                    {u.status}
                                </span>
                            </div>
                            <div style={styles.itemPreview}>
                                <span style={{ color: '#999', fontSize: '12px' }}>
                                    {u.strike_count > 0 ? `⚠️ ${u.strike_count} strike(s)` : 'Tap to message'}
                                </span>
                            </div>
                        </div>
                    </div>
                ))}

                {/* Empty states */}
                {!loading && tab === 'chats' && conversations.length === 0 && (
                    <div style={styles.empty}>
                        <div style={styles.emptyIcon}>💬</div>
                        <p>No conversations yet.</p>
                        <p style={{fontSize:'13px',color:'#aaa'}}>Search for people to start chatting!</p>
                    </div>
                )}
                {!loading && tab === 'groups' && groups.length === 0 && (
                    <div style={styles.empty}>
                        <div style={styles.emptyIcon}>👥</div>
                        <p>No groups yet.</p>
                        <p style={{fontSize:'13px',color:'#aaa'}}>Create a group to get started.</p>
                    </div>
                )}
            </div>
        </div>
    );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = {
    sidebar: {
        width: '340px',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid #e0e0e0',
        background: '#fff',
        height: '100vh',
        overflow: 'hidden',
    },
    header: {
        background: '#075E54',
        padding: '16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    headerUser: { display: 'flex', alignItems: 'center', gap: '12px' },
    headerUsername: { color: 'white', fontWeight: 600, fontSize: '15px' },
    statusBadge: { fontSize: '11px', fontWeight: 600, marginTop: '2px' },
    logoutBtn: {
        background: 'rgba(255,255,255,0.15)',
        border: 'none',
        color: 'white',
        borderRadius: '8px',
        padding: '6px 10px',
        cursor: 'pointer',
        fontSize: '16px',
    },
    avatar: {
        width: '42px', height: '42px', borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'white', fontWeight: 700, fontSize: '14px',
    },
    tabs: {
        display: 'flex',
        borderBottom: '1px solid #eee',
        background: '#f8f9fa',
    },
    tabBtn: {
        flex: 1, padding: '12px 4px',
        border: 'none', background: 'none',
        cursor: 'pointer', fontSize: '12px',
        fontWeight: 600, color: '#666',
        fontFamily: 'inherit',
        transition: 'all 0.2s',
    },
    tabActive: {
        color: '#075E54',
        borderBottom: '3px solid #075E54',
        background: 'white',
    },
    searchBox: { padding: '10px 12px', background: '#f8f9fa' },
    searchInput: {
        width: '100%', padding: '8px 12px',
        border: '1px solid #ddd', borderRadius: '20px',
        fontSize: '14px', outline: 'none',
        boxSizing: 'border-box', fontFamily: 'inherit',
    },
    createGroupBtn: {
        margin: '10px 12px',
        background: '#25D366', color: 'white',
        border: 'none', borderRadius: '8px',
        padding: '8px 16px', cursor: 'pointer',
        fontWeight: 600, fontSize: '13px',
        fontFamily: 'inherit',
    },
    list: { flex: 1, overflowY: 'auto' },
    item: {
        display: 'flex', alignItems: 'center', gap: '12px',
        padding: '12px 16px', cursor: 'pointer',
        borderBottom: '1px solid #f0f0f0',
        transition: 'background 0.15s',
    },
    itemActive: { background: '#e8f5e9' },
    itemInfo: { flex: 1, minWidth: 0 },
    itemHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
    itemName: { fontWeight: 600, fontSize: '14px', color: '#111' },
    itemTime: { fontSize: '11px', color: '#aaa' },
    itemPreview: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' },
    previewText: { fontSize: '13px', color: '#777', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 },
    unreadBadge: {
        background: '#25D366', color: 'white',
        borderRadius: '50%', minWidth: '20px', height: '20px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '11px', fontWeight: 700, marginLeft: '8px',
    },
    adminBadge: {
        background: '#8E44AD', color: 'white',
        borderRadius: '4px', padding: '2px 6px',
        fontSize: '9px', fontWeight: 700, marginLeft: '8px',
    },
    loading: { padding: '20px', textAlign: 'center', color: '#999' },
    empty: { padding: '40px 20px', textAlign: 'center', color: '#666' },
    emptyIcon: { fontSize: '48px', marginBottom: '12px' },
};
