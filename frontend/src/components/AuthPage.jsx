// frontend/src/components/AuthPage.jsx
// Combined Login + Register page

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../api';

export default function AuthPage() {
    const { login } = useAuth();
    const [mode, setMode]       = useState('login'); // 'login' | 'register'
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError]       = useState('');
    const [loading, setLoading]   = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            let res;
            if (mode === 'login') {
                res = await authAPI.login(username, password);
            } else {
                res = await authAPI.register(username, password);
            }
            login(res.data.token, res.data.user);
        } catch (err) {
            setError(err.response?.data?.error || 'Something went wrong');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={styles.page}>
            {/* Left panel - branding */}
            <div style={styles.left}>
                <div style={styles.logo}>💬</div>
                <h1 style={styles.brand}>ChatApp</h1>
                <p style={styles.tagline}>
                    Simple. Fast. Secure.<br />
                    Connect with anyone, anywhere.
                </p>
                <div style={styles.dbBadge}>
                    🔒 Powered by MySQL Triggers<br />
                    <span style={styles.dbSubtext}>Auto-moderation built into the database</span>
                </div>
            </div>

            {/* Right panel - form */}
            <div style={styles.right}>
                <div style={styles.card}>
                    <h2 style={styles.title}>
                        {mode === 'login' ? 'Welcome back' : 'Create account'}
                    </h2>
                    <p style={styles.subtitle}>
                        {mode === 'login'
                            ? 'Sign in to continue chatting'
                            : 'Join ChatApp today'}
                    </p>

                    {error && (
                        <div style={styles.errorBanner}>
                            ⚠️ {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} style={styles.form}>
                        <div style={styles.field}>
                            <label style={styles.label}>Username</label>
                            <input
                                style={styles.input}
                                type="text"
                                placeholder="Enter username"
                                value={username}
                                onChange={e => setUsername(e.target.value)}
                                required
                                minLength={3}
                                autoFocus
                            />
                        </div>

                        <div style={styles.field}>
                            <label style={styles.label}>Password</label>
                            <input
                                style={styles.input}
                                type="password"
                                placeholder="Enter password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                required
                                minLength={4}
                            />
                        </div>

                        <button
                            type="submit"
                            style={{ ...styles.btn, opacity: loading ? 0.7 : 1 }}
                            disabled={loading}
                        >
                            {loading
                                ? '⏳ Please wait...'
                                : mode === 'login' ? '🚀 Sign In' : '✨ Create Account'}
                        </button>
                    </form>

                    <p style={styles.toggle}>
                        {mode === 'login' ? "Don't have an account? " : 'Already registered? '}
                        <button
                            style={styles.toggleBtn}
                            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}
                        >
                            {mode === 'login' ? 'Register' : 'Sign in'}
                        </button>
                    </p>
                </div>
            </div>
        </div>
    );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = {
    page: {
        display: 'flex',
        height: '100vh',
        fontFamily: "'Inter', sans-serif",
        background: '#f0f2f5',
    },
    left: {
        flex: 1,
        background: 'linear-gradient(135deg, #075E54 0%, #128C7E 50%, #25D366 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '40px',
        color: 'white',
    },
    logo: { fontSize: '72px', marginBottom: '16px' },
    brand: { fontSize: '42px', fontWeight: 700, margin: '0 0 12px', letterSpacing: '-1px' },
    tagline: {
        fontSize: '18px', textAlign: 'center', opacity: 0.9,
        lineHeight: 1.7, marginBottom: '40px',
    },
    dbBadge: {
        background: 'rgba(255,255,255,0.15)',
        borderRadius: '12px',
        padding: '16px 24px',
        textAlign: 'center',
        fontSize: '14px',
        backdropFilter: 'blur(8px)',
        border: '1px solid rgba(255,255,255,0.2)',
        lineHeight: 1.8,
    },
    dbSubtext: { fontSize: '12px', opacity: 0.8 },
    right: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '40px',
    },
    card: {
        background: 'white',
        borderRadius: '20px',
        padding: '48px',
        width: '100%',
        maxWidth: '420px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.1)',
    },
    title: {
        fontSize: '28px', fontWeight: 700, color: '#111',
        margin: '0 0 8px',
    },
    subtitle: { color: '#667', fontSize: '15px', margin: '0 0 28px' },
    errorBanner: {
        background: '#fff3cd',
        border: '1px solid #ffcc00',
        borderRadius: '8px',
        padding: '12px 16px',
        marginBottom: '20px',
        color: '#856404',
        fontSize: '14px',
    },
    form: { display: 'flex', flexDirection: 'column', gap: '20px' },
    field: { display: 'flex', flexDirection: 'column', gap: '6px' },
    label: { fontSize: '13px', fontWeight: 600, color: '#333', textTransform: 'uppercase', letterSpacing: '0.5px' },
    input: {
        border: '2px solid #e8ecef',
        borderRadius: '10px',
        padding: '12px 16px',
        fontSize: '15px',
        outline: 'none',
        transition: 'border-color 0.2s',
        fontFamily: 'inherit',
    },
    btn: {
        background: 'linear-gradient(135deg, #075E54, #25D366)',
        color: 'white',
        border: 'none',
        borderRadius: '10px',
        padding: '14px',
        fontSize: '15px',
        fontWeight: 600,
        cursor: 'pointer',
        marginTop: '8px',
        fontFamily: 'inherit',
        transition: 'transform 0.1s',
    },
    toggle: { textAlign: 'center', marginTop: '24px', color: '#666', fontSize: '14px' },
    toggleBtn: {
        background: 'none', border: 'none', color: '#075E54',
        cursor: 'pointer', fontWeight: 600, fontSize: '14px',
        textDecoration: 'underline',
    },
};
