// backend/controllers/authController.js
// Handles user registration and login

const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const {
    callProcedure,
    firstRow,
    procedureErrorMessage,
} = require('../utils/dbHelpers');
require('dotenv').config();

// Generate a random pastel color for the user's avatar
function randomAvatarColor() {
    const colors = ['#FF6B6B','#4ECDC4','#45B7D1','#96CEB4','#FFEAA7',
                    '#DDA0DD','#98D8C8','#F7DC6F','#BB8FCE','#85C1E9'];
    return colors[Math.floor(Math.random() * colors.length)];
}

// POST /api/auth/register
async function register(req, res) {
    const { username, password } = req.body;

    // Basic validation
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
    }
    if (username.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters' });
    }
    if (password.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }

    try {
        // Hash password with bcrypt (salt rounds = 10)
        const hashedPassword = await bcrypt.hash(password, 10);
        const avatarColor    = randomAvatarColor();

        const createdUser = firstRow(
            await callProcedure(
                'CALL create_user(?, ?, ?)',
                [username, hashedPassword, avatarColor]
            )
        );
        const userId = createdUser.user_id;

        // Create JWT token
        const token = jwt.sign(
            { user_id: userId, username },
            process.env.JWT_SECRET || 'secret',
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        return res.status(201).json({
            message: 'Registration successful',
            token,
            user: createdUser
        });

    } catch (err) {
        const procedureMessage = procedureErrorMessage(err, 'Server error during registration');
        if (procedureMessage) {
            return res.status(409).json({ error: procedureMessage });
        }
        console.error('Register error:', err);
        return res.status(500).json({ error: 'Server error during registration' });
    }
}

// POST /api/auth/login
async function login(req, res) {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
    }

    try {
        const user = firstRow(
            await callProcedure('CALL get_user_by_username(?)', [username])
        );

        if (!user) {
            return res.status(401).json({ error: 'Invalid username or password' });
        }

        // Compare password with hashed value
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid username or password' });
        }

        // Create JWT
        const token = jwt.sign(
            { user_id: user.user_id, username: user.username },
            process.env.JWT_SECRET || 'secret',
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        return res.json({
            message: 'Login successful',
            token,
            user: {
                user_id:      user.user_id,
                username:     user.username,
                avatar_color: user.avatar_color,
                status:       user.status,
                strike_count: user.strike_count
            }
        });

    } catch (err) {
        console.error('Login error:', err);
        return res.status(500).json({ error: 'Server error during login' });
    }
}

// GET /api/auth/me  — returns current user from token
async function getMe(req, res) {
    try {
        const user = firstRow(
            await callProcedure('CALL get_user_profile(?)', [req.user.user_id])
        );
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        return res.json(user);
    } catch (err) {
        console.error('GetMe error:', err);
        return res.status(500).json({ error: 'Server error' });
    }
}

module.exports = { register, login, getMe };
