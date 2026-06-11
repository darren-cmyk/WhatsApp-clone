// frontend/src/context/AuthContext.js
// Global auth state using React Context

import React, { createContext, useContext, useState, useEffect } from 'react';
import { authAPI } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser]       = useState(null);
    const [loading, setLoading] = useState(true); // true while checking stored token

    // On mount: restore session from localStorage
    useEffect(() => {
        const token = localStorage.getItem('token');
        const savedUser = localStorage.getItem('user');
        if (token && savedUser) {
            try {
                setUser(JSON.parse(savedUser));
                // Verify token is still valid with backend
                authAPI.getMe()
                    .then(res => setUser(res.data))
                    .catch(() => logout()) // Token expired
                    .finally(() => setLoading(false));
            } catch {
                setLoading(false);
            }
        } else {
            setLoading(false);
        }
    }, []);

    const login = (token, userData) => {
        localStorage.setItem('token', token);
        localStorage.setItem('user', JSON.stringify(userData));
        setUser(userData);
    };

    const logout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setUser(null);
    };

    // Called after a message is rejected due to strikes — update local user state
    const refreshUser = async () => {
        try {
            const res = await authAPI.getMe();
            const updated = res.data;
            setUser(updated);
            localStorage.setItem('user', JSON.stringify(updated));
        } catch (err) {
            console.error('Failed to refresh user:', err);
        }
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading, refreshUser }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    return useContext(AuthContext);
}
