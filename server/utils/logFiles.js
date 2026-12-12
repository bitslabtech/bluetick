// Read-only access to the server's own log files, for the superadmin log viewer.
// Same folder the logger writes to (utils/winston.js): LOG_DIR, or <server>/logs.
// Only these names are ever opened, so a request can't reach any other file:
//   server.log, server-YYYY-MM-DD.log, crash.log
const fs = require('fs');
const path = require('path');

const NAME_RE = /^(server(-\d{4}-\d{2}-\d{2})?|crash)\.log$/;
const MAX_LINES = 2000;
const LEVELS = ['error', 'warn', 'info'];

const getLogsDir = () => (process.env.LOG_DIR
    ? path.resolve(process.env.LOG_DIR)
    : path.join(__dirname, '../logs'));

const isValidName = (name) => typeof name === 'string' && NAME_RE.test(name);

// Full path of an allowed log file that exists, or null.
const resolveLogFile = (name) => {
    if (!isValidName(name)) return null;
    const full = path.join(getLogsDir(), name);
    try {
        return fs.statSync(full).isFile() ? full : null;
    } catch (e) {
        return null;
    }
};

// Newest first: server.log (live), then daily files by date, then crash.log.
const listLogFiles = () => {
    let names = [];
    try {
        names = fs.readdirSync(getLogsDir()).filter(isValidName);
    } catch (e) {
        return [];
    }
    const rank = (n) => (n === 'server.log' ? 0 : n === 'crash.log' ? 2 : 1);
    return names
        .map((name) => {
            const st = fs.statSync(path.join(getLogsDir(), name));
            const day = (name.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
            const kind = name === 'server.log' ? 'live' : name === 'crash.log' ? 'crash' : 'daily';
            return { name, kind, day, size: st.size, modifiedAt: st.mtime.toISOString() };
        })
        .sort((a, b) => rank(a.name) - rank(b.name) || String(b.day).localeCompare(String(a.day)));
};

// Lines look like "[2026-12-13 10:00:00] [ERROR] message"; continuation lines have no level.
const lineLevel = (line) => {
    const m = line.match(/^\[[^\]]*\] \[(ERROR|WARN|INFO|DEBUG|VERBOSE)\]/);
    return m ? m[1].toLowerCase() : null;
};

/**
 * Last `lines` matching lines of a log file.
 * level: 'all' | 'error' (errors only) | 'warn' (warnings and errors).
 * q: case-insensitive text search.
 */
const readLogFile = (name, { level = 'all', q = '', lines = 500 } = {}) => {
    const full = resolveLogFile(name);
    if (!full) return null;
    const limit = Math.min(Math.max(parseInt(lines, 10) || 500, 1), MAX_LINES);
    const allowed = level === 'error' ? ['error'] : level === 'warn' ? ['error', 'warn'] : null;
    const needle = String(q || '').trim().toLowerCase();

    const all = fs.readFileSync(full, 'utf8').split('\n');
    if (all.length && all[all.length - 1] === '') all.pop();

    let current = null; // level of the entry a continuation line belongs to
    const matched = [];
    for (const line of all) {
        const lv = lineLevel(line);
        if (lv) current = lv;
        if (allowed && !allowed.includes(current)) continue;
        if (needle && !line.toLowerCase().includes(needle)) continue;
        matched.push(line);
    }
    return {
        name,
        totalLines: all.length,
        matchedLines: matched.length,
        truncated: matched.length > limit,
        lines: matched.slice(-limit),
    };
};

module.exports = { getLogsDir, isValidName, resolveLogFile, listLogFiles, readLogFile, LEVELS, MAX_LINES };
