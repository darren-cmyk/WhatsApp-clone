// frontend/src/components/WelcomeScreen.jsx
// Shown in the main area when no chat/group is selected

import React from 'react';
import { useAuth } from '../context/AuthContext';

const STATUS_INFO = {
    ACTIVE:  { icon: '✅', color: '#25D366', text: 'Your account is in good standing.' },
    WARNING: { icon: '⚠️', color: '#FFC107', text: 'You have received a warning for restricted content.' },
    BLOCKED: { icon: '🚫', color: '#DC3545', text: 'Your account is blocked. You cannot send messages.' },
};

export default function WelcomeScreen() {
    const { user } = useAuth();
    const statusInfo = STATUS_INFO[user?.status || 'ACTIVE'];

    return (
        <div style={styles.container}>
            <div style={styles.content}>
                {/* App logo */}
                <div style={styles.logoRing}>
                    <span style={styles.logo}>💬</span>
                </div>

                <h1 style={styles.title}>ChatApp</h1>
                <p style={styles.subtitle}>
                    Select a conversation from the left panel to start chatting,<br />
                    or search for users to start a new conversation.
                </p>

                {/* User status card */}
                <div style={{ ...styles.statusCard, borderColor: statusInfo.color }}>
                    <div style={styles.statusHeader}>
                        <span style={{ fontSize: '24px' }}>{statusInfo.icon}</span>
                        <div>
                            <div style={{ ...styles.statusLabel, color: statusInfo.color }}>
                                Account Status: {user?.status}
                            </div>
                            <div style={styles.statusText}>{statusInfo.text}</div>
                        </div>
                    </div>
                    {(user?.strike_count || 0) > 0 && (
                        <div style={styles.strikesRow}>
                            {[0, 1, 2].map(i => (
                                <div
                                    key={i}
                                    style={{
                                        ...styles.strikeBar,
                                        background: i < (user?.strike_count || 0) ? statusInfo.color : '#e0e0e0',
                                    }}
                                />
                            ))}
                            <span style={{ fontSize: '13px', color: '#666', marginLeft: '8px' }}>
                                {user?.strike_count}/3 strikes
                            </span>
                        </div>
                    )}
                </div>

                {/* DB Features callout */}
                <div style={styles.dbPanel}>
                    <div style={styles.dbTitle}>🧠 Database-Driven Moderation</div>
                    <div style={styles.dbFeature}>
                        <span style={styles.dbDot} />
                        MySQL BEFORE INSERT trigger scans every message
                    </div>
                    <div style={styles.dbFeature}>
                        <span style={styles.dbDot} />
                        Restricted words checked at the database layer
                    </div>
                    <div style={styles.dbFeature}>
                        <span style={styles.dbDot} />
                        Strikes auto-increment, SIGNAL aborts the INSERT
                    </div>
                    <div style={styles.dbFeature}>
                        <span style={styles.dbDot} />
                        All violations logged to the Logs table
                    </div>
                    <div style={styles.dbNote}>
                        Try sending: "spam", "scam", "abuse", "hate", or "badword"
                    </div>
                </div>
            </div>
        </div>
    );
}

const styles = {
    container: {
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#f0f2f5', height: '100vh',
    },
    content: {
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        maxWidth: '480px', padding: '40px 24px', textAlign: 'center',
    },
    logoRing: {
        width: '100px', height: '100px', borderRadius: '50%',
        background: 'linear-gradient(135deg, #075E54, #25D366)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        marginBottom: '24px', boxShadow: '0 8px 32px rgba(7,94,84,0.25)',
    },
    logo: { fontSize: '48px' },
    title: { fontSize: '32px', fontWeight: 700, color: '#111', margin: '0 0 12px', letterSpacing: '-0.5px' },
    subtitle: { color: '#666', fontSize: '15px', lineHeight: 1.7, margin: '0 0 28px' },
    statusCard: {
        width: '100%', background: 'white', borderRadius: '14px',
        padding: '18px 20px', border: '2px solid',
        marginBottom: '20px', textAlign: 'left',
        boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
    },
    statusHeader: { display: 'flex', alignItems: 'center', gap: '14px' },
    statusLabel: { fontWeight: 700, fontSize: '15px' },
    statusText: { color: '#666', fontSize: '13px', marginTop: '2px' },
    strikesRow: { display: 'flex', alignItems: 'center', marginTop: '12px', gap: '4px' },
    strikeBar: { width: '40px', height: '6px', borderRadius: '3px', transition: 'background 0.3s' },
    dbPanel: {
        width: '100%', background: '#1a1a2e', borderRadius: '14px',
        padding: '20px', textAlign: 'left',
        boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
    },
    dbTitle: { color: '#25D366', fontWeight: 700, fontSize: '14px', marginBottom: '14px' },
    dbFeature: { display: 'flex', alignItems: 'center', gap: '10px', color: '#ccc', fontSize: '13px', marginBottom: '8px' },
    dbDot: { width: '6px', height: '6px', borderRadius: '50%', background: '#25D366', flexShrink: 0 },
    dbNote: {
        marginTop: '14px', background: 'rgba(255,255,255,0.07)',
        borderRadius: '8px', padding: '10px 12px',
        color: '#FFC107', fontSize: '12px', fontStyle: 'italic',
    },
};
