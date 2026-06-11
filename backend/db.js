// backend/db.js
// MySQL connection pool using mysql2/promise
// We use a pool (not single connection) so multiple requests can run concurrently

const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
    host:     process.env.DB_HOST     || 'localhost',
    user:     process.env.DB_USER     || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME     || 'whatsapp_clone',
    port:     process.env.DB_PORT     || 3306,
    waitForConnections: true,
    connectionLimit: 10,    // max 10 simultaneous connections
    queueLimit: 0
});

// Test the connection when the app starts
async function testConnection() {
    try {
        const conn = await pool.getConnection();
        console.log('✅ MySQL connected successfully');
        conn.release();
    } catch (err) {
        console.error('❌ MySQL connection failed:', err.message);
        process.exit(1); // Stop server if DB is unreachable
    }
}

testConnection();

module.exports = pool;
