// frontend/src/components/CreateGroupModal.jsx
// Modal dialog for creating a new group and selecting initial members

import React, { useState, useEffect } from 'react';
import { messageAPI, groupAPI } from '../api';
import { useAuth } from '../context/AuthContext';

export default function CreateGroupModal({ onClose, onCreated }) {
    const { user } = useAuth();
    const [groupName, setGroupName]   = useState('');
    const [allUsers, setAllUsers]     = useState([]);
    const [selected, setSelected]     = useState([]);
    const [loading, setLoading]       = useState(false);
    const [error, setError]           = useState('');

    useEffect(() => {
        messageAPI.getUsers().then(res => setAllUsers(res.data)).catch(console.error);
    }, []);

    const toggleUser = (uid) => {
        setSelected(prev =>
            prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]
        );
    };

    const handleCreate = async () => {
        if (!groupName.trim()) return setError('Group name is required');
        setLoading(true);
        setError('');
        try {
            const res = await groupAPI.createGroup(groupName.trim(), selected);
            onCreated(res.data.group);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to create group');
        } finally {
            setLoading(false);
        }
    };

    const getInitials = (name) => name ? name.slice(0, 2).toUpperCase() : '??';

    return (
        <div style={styles.overlay} onClick={e => e.target === e.currentTarget && onClose()}>
            <div style={styles.modal}>
                <div style={styles.header}>
                    <h2 style={styles.title}>Create New Group</h2>
                    <button style={styles.closeBtn} onClick={onClose}>✕</button>
                </div>

                {error && <div style={styles.error}>⚠️ {error}</div>}

                <div style={styles.field}>
                    <label style={styles.label}>Group Name</label>
                    <input
                        style={styles.input}
                        type="text"
                        placeholder="Enter group name..."
                        value={groupName}
                        onChange={e => setGroupName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleCreate()}
                        autoFocus
                        maxLength={100}
                    />
                </div>

                <div style={styles.field}>
                    <label style={styles.label}>Add Members ({selected.length} selected)</label>
                    <div style={styles.userList}>
                        {allUsers.map(u => (
                            <div
                                key={u.user_id}
                                style={{
                                    ...styles.userItem,
                                    ...(selected.includes(u.user_id) ? styles.userItemSelected : {})
                                }}
                                onClick={() => toggleUser(u.user_id)}
                            >
                                <div style={{ ...styles.avatar, background: u.avatar_color || '#128C7E' }}>
                                    {getInitials(u.username)}
                                </div>
                                <span style={styles.username}>{u.username}</span>
                                {selected.includes(u.user_id) && (
                                    <span style={styles.checkmark}>✓</span>
                                )}
                            </div>
                        ))}
                        {allUsers.length === 0 && (
                            <p style={{ color: '#999', textAlign: 'center', padding: '20px' }}>
                                No other users found
                            </p>
                        )}
                    </div>
                </div>

                <div style={styles.footer}>
                    <button style={styles.cancelBtn} onClick={onClose}>Cancel</button>
                    <button
                        style={{ ...styles.createBtn, opacity: (loading || !groupName.trim()) ? 0.7 : 1 }}
                        onClick={handleCreate}
                        disabled={loading || !groupName.trim()}
                    >
                        {loading ? 'Creating...' : '✨ Create Group'}
                    </button>
                </div>
            </div>
        </div>
    );
}

const styles = {
    overlay: {
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000, backdropFilter: 'blur(4px)',
    },
    modal: {
        background: 'white', borderRadius: '16px',
        padding: '28px', width: '440px', maxWidth: '90vw',
        boxShadow: '0 25px 80px rgba(0,0,0,0.25)',
    },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
    title: { margin: 0, fontSize: '20px', fontWeight: 700, color: '#075E54' },
    closeBtn: { background: 'none', border: 'none', cursor: 'pointer', fontSize: '20px', color: '#999' },
    error: { background: '#FFEBEE', color: '#C62828', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px' },
    field: { marginBottom: '20px' },
    label: { display: 'block', fontSize: '12px', fontWeight: 700, color: '#333', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' },
    input: { width: '100%', border: '2px solid #e8ecef', borderRadius: '10px', padding: '10px 14px', fontSize: '15px', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' },
    userList: { border: '1px solid #eee', borderRadius: '10px', maxHeight: '220px', overflowY: 'auto' },
    userItem: { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', cursor: 'pointer', transition: 'background 0.15s' },
    userItemSelected: { background: '#E8F5E9' },
    avatar: { width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: '12px', flexShrink: 0 },
    username: { flex: 1, fontSize: '14px', fontWeight: 500, color: '#111' },
    checkmark: { color: '#25D366', fontWeight: 700, fontSize: '16px' },
    footer: { display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' },
    cancelBtn: { background: '#f0f0f0', border: 'none', borderRadius: '8px', padding: '10px 20px', cursor: 'pointer', fontSize: '14px', fontFamily: 'inherit', fontWeight: 600, color: '#555' },
    createBtn: { background: 'linear-gradient(135deg, #075E54, #25D366)', border: 'none', borderRadius: '8px', padding: '10px 20px', cursor: 'pointer', fontSize: '14px', fontFamily: 'inherit', fontWeight: 600, color: 'white' },
};
