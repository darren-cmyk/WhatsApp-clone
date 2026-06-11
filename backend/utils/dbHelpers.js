// backend/utils/dbHelpers.js
// Small helpers to keep stored procedure calls easy to read.

const db = require('../db');

async function callProcedure(sql, params = [], connection = db) {
    const [resultSets] = await connection.query(sql, params);
    return resultSets;
}

function firstResultSet(resultSets) {
    if (Array.isArray(resultSets) && Array.isArray(resultSets[0])) {
        return resultSets[0];
    }
    return Array.isArray(resultSets) ? resultSets : [];
}

function firstRow(resultSets) {
    const rows = firstResultSet(resultSets);
    return rows[0] || null;
}

function procedureErrorMessage(err, fallback) {
    if (err.code === 'ER_SIGNAL_EXCEPTION' || err.sqlState === '45000') {
        return err.message || fallback;
    }
    return null;
}

module.exports = {
    callProcedure,
    firstResultSet,
    firstRow,
    procedureErrorMessage,
};
