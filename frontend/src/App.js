// frontend/src/App.js
// Root component: manages socket connection and top-level view switching

import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './context/AuthContext';
import AuthPage          from './components/AuthPage';
import Sidebar           from './components/Sidebar';
import ChatWindow        from './components/ChatWindow';
import GroupChatWindow   from './components/GroupChatWindow';
import WelcomeScreen     from './components/WelcomeScreen';
import CreateGroupModal  from './components/CreateGroupModal';

export default function App() {
    const { user, loading }      = useAuth();
    const [selectedChat, setSelectedChat]   = useState(null); // a User object
    const [selectedGroup, setSelectedGroup] = useState(null); // a Group object
    const [onlineUsers, setOnlineUsers]     = useState([]);
    const [socket, setSocket] = useState(null);
    const [chatRefreshToken, setChatRefreshToken] = useState(0);
    const [showCreateGroup, setShowCreateGroup] = useState(false);
    const [groupRefreshToken, setGroupRefreshToken] = useState(0);
    const socketRef = useRef(null);

    // ── Connect Socket.io when user logs in ───────────────────────────────────
    useEffect(() => {
        if (!user) {
            // Clean up socket on logout
            if (socketRef.current) {
                socketRef.current.disconnect();
                socketRef.current = null;
            }
            setSocket(null);
            return;
        }

        const token = localStorage.getItem('token');
        const socket = io('http://localhost:5000', {
            auth: { token },
            transports: ['websocket', 'polling'],
        });

        socket.on('connect', () => {
            console.log('Socket connected:', socket.id);
        });

        socket.on('online_users', (users) => {
            setOnlineUsers(users);
        });

        socket.on('receive_message', () => {
            setChatRefreshToken(token => token + 1);
        });

        socket.on('receive_group_message', () => {
            setGroupRefreshToken(token => token + 1);
        });

        socket.on('connect_error', (err) => {
            console.error('Socket error:', err.message);
        });

        socketRef.current = socket;
        setSocket(socket);

        return () => {
            socket.disconnect();
            socketRef.current = null;
            setSocket(null);
        };
    }, [user?.user_id]);

    // Show loading spinner while checking stored session
    if (loading) {
        return (
            <div style={styles.loader}>
                <div style={styles.loaderIcon}>💬</div>
                <div style={styles.loaderText}>Loading ChatApp...</div>
            </div>
        );
    }

    // Not logged in → show auth page
    if (!user) {
        return <AuthPage />;
    }

    // Logged in → main app layout
    return (
        <div style={styles.app}>
            {/* Left sidebar */}
            <Sidebar
                onSelectChat={(u) => { setSelectedChat(u); setSelectedGroup(null); }}
                onSelectGroup={(g) => { setSelectedGroup(g); setSelectedChat(null); }}
                onCreateGroup={() => setShowCreateGroup(true)}
                selectedChat={selectedChat}
                selectedGroup={selectedGroup}
                chatRefreshToken={chatRefreshToken}
                groupRefreshToken={groupRefreshToken}
            />

            {/* Right content area */}
            {selectedChat ? (
                <ChatWindow
                    key={selectedChat.user_id}
                    chatUser={selectedChat}
                    socket={socket}
                    onlineUsers={onlineUsers}
                    onConversationChange={() => setChatRefreshToken(token => token + 1)}
                />
            ) : selectedGroup ? (
                <GroupChatWindow
                    key={selectedGroup.group_id}
                    group={selectedGroup}
                    socket={socket}
                    onlineUsers={onlineUsers}
                    onGroupChange={() => setGroupRefreshToken(token => token + 1)}
                />
            ) : (
                <WelcomeScreen />
            )}

            {/* Create group modal */}
            {showCreateGroup && (
                <CreateGroupModal
                    onClose={() => setShowCreateGroup(false)}
                    onCreated={(group) => {
                        setShowCreateGroup(false);
                        setSelectedGroup(group);
                        setSelectedChat(null);
                        setGroupRefreshToken(token => token + 1);
                    }}
                />
            )}
        </div>
    );
}

const styles = {
    app: {
        display: 'flex',
        height: '100vh',
        overflow: 'hidden',
        fontFamily: "'Inter', sans-serif",
    },
    loader: {
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#075E54',
        color: 'white',
        fontFamily: "'Inter', sans-serif",
    },
    loaderIcon: { fontSize: '64px', marginBottom: '16px' },
    loaderText: { fontSize: '18px', opacity: 0.85 },
};
