const { catalogForRun, isPlausibleCompletedRun, isPlausibleTime, runTokenTtlMs, sanitizeLeaderboardScope } = require('./shared/run-rules.cjs');
const { sanitizeGameVersion } = require('./shared/version.cjs');
const LevelVotes = require('./shared/level-votes.cjs');
const { build, OUTPUT: PUBLIC_ROOT } = require('./scripts/build.cjs');
// Simple HTTP server for NovaWing
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 4000;
const HOST = '0.0.0.0';
const LEADERBOARD_LIMIT = 10;
const MAX_REQUEST_BODY_BYTES = 16 * 1024;
// A full campaign opens one campaign token plus one token per level.
const RUN_REQUEST_LIMIT = 120;
const RUN_REQUEST_WINDOW_MS = 60 * 60 * 1000;

const DATA_DIR = path.join(__dirname, 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
const LEVEL_VOTES_FILE = path.join(DATA_DIR, 'level-votes.json');
const activeRuns = new Map();
const runRequestLog = new Map();
let leaderboardWriteQueue = Promise.resolve();

function isPublicRequest(requestPath) {
    return !requestPath.split('/').some(part => part.startsWith('.')) &&
        /^\/(?:[\w.-]+\/)*[\w.-]+\.(html|css|m?js|json|atlas|txt|png|jpe?g|webp|avif|svg|ogg|mp3|wav|m4a|woff2?)$/i.test(requestPath);
}

function sendJson(res, statusCode, payload) {
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    res.end(JSON.stringify(payload));
}

function readRequestJson(req) {
    return new Promise((resolve, reject) => {
        const contentLength = Number(req.headers['content-length']);
        if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
            reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
            req.resume();
            return;
        }

        let body = '';
        let settled = false;
        let byteLength = 0;

        const settle = (fn, value) => {
            if (settled) return;
            settled = true;
            fn(value);
        };

        req.on('data', chunk => {
            if (settled) return;
            byteLength += chunk.length;
            if (byteLength > MAX_REQUEST_BODY_BYTES) {
                settle(reject, Object.assign(new Error('Request body too large'), { statusCode: 413 }));
                req.destroy();
                return;
            }
            body += chunk;
        });

        req.on('end', () => {
            if (settled) return;
            if (!body) {
                settle(resolve, {});
                return;
            }

            try {
                settle(resolve, JSON.parse(body));
            } catch (err) {
                settle(reject, Object.assign(new Error('Invalid JSON'), { statusCode: 400 }));
            }
        });

        req.on('error', err => settle(reject, err));
    });
}

async function readLeaderboard() {
    try {
        const raw = await fs.promises.readFile(LEADERBOARD_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];

        return sortLeaderboard(parsed.map(normalizeEntry).filter(Boolean));
    } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
    }
}

async function writeLeaderboard(entries) {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    await fs.promises.writeFile(LEADERBOARD_FILE, JSON.stringify(entries, null, 2) + '\n');
}

function normalizeEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;

    const name = sanitizeName(entry.name);
    const version = sanitizeGameVersion(entry.version);
    const scope = sanitizeLeaderboardScope(entry.scope);
    const timeMs = Math.round(Number(entry.timeMs));
    const score = Math.round(Number(entry.score));
    const kills = Math.round(Number(entry.kills));
    const accuracy = Math.round(Number(entry.accuracy));

    if (!isPlausibleTime(timeMs, scope, catalogForRun(scope, version))) return null;
    if (!Number.isFinite(score) || score < 0 || score > 1000000) return null;
    if (!Number.isFinite(kills) || kills < 0 || kills > 10000) return null;
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) return null;

    return {
        id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 80) : crypto.randomUUID(),
        version,
        scope,
        name,
        timeMs,
        score,
        kills,
        accuracy,
        continues: Number(entry.continues) || 0,
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString()
    };
}

function sanitizeName(value) {
    const cleaned = String(value || '')
        .replace(/[^\w .-]/g, '')
        .trim()
        .slice(0, 14);

    return cleaned || 'Pilot';
}

function sortLeaderboard(entries) {
    return entries.sort((a, b) => {
        if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
        if (a.score !== b.score) return b.score - a.score;
        if (a.kills !== b.kills) return b.kills - a.kills;
        return String(a.createdAt).localeCompare(String(b.createdAt));
    });
}

async function handleLeaderboardRequest(req, res) {
    if (req.method === 'GET') {
        const version = getRequestVersion(req);
        const scope = getRequestScope(req);
        const entries = (await readLeaderboard())
            .filter(entry => entry.version === version && entry.scope === scope)
            .slice(0, LEADERBOARD_LIMIT);
        sendJson(res, 200, { version, scope, entries });
        return;
    }

    if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'GET, POST' });
        res.end('Method not allowed');
        return;
    }

    const payload = await readRequestJson(req);
    // Stats were locked at run completion. Leaderboard POST may only choose a name.
    const runValidation = inspectRunToken(payload);
    if (!runValidation.ok) {
        sendJson(res, 400, { error: runValidation.error });
        return;
    }

    const submittedEntry = normalizeEntry({
        name: payload.name,
        version: runValidation.version,
        scope: runValidation.scope,
        timeMs: runValidation.timeMs,
        score: runValidation.score,
        kills: runValidation.kills,
        accuracy: runValidation.accuracy,
        continues: runValidation.continues,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString()
    });

    if (!submittedEntry || !isPlausibleCompletedRun(submittedEntry)) {
        sendJson(res, 400, { error: 'Invalid leaderboard entry' });
        return;
    }

    const consumed = markRunTokenUsed(runValidation.runId);
    if (!consumed.ok) {
        sendJson(res, 400, { error: consumed.error });
        return;
    }

    const result = await queueLeaderboardWrite(async () => {
        const entries = await readLeaderboard();
        const sorted = sortLeaderboard(entries.concat(submittedEntry));
        const versionEntries = sorted.filter(entry =>
            entry.version === submittedEntry.version && entry.scope === submittedEntry.scope
        );
        const rank = versionEntries.findIndex(entry => entry.id === submittedEntry.id) + 1;
        const savedEntries = sorted.filter(entry => {
            const sameVersionRank = sorted
                .filter(candidate =>
                    candidate.version === entry.version && candidate.scope === entry.scope
                )
                .findIndex(candidate => candidate.id === entry.id);
            return sameVersionRank >= 0 && sameVersionRank < LEADERBOARD_LIMIT;
        });
        await writeLeaderboard(savedEntries);
        return { rank, savedEntries: versionEntries.slice(0, LEADERBOARD_LIMIT) };
    });

    sendJson(res, 201, {
        entry: submittedEntry,
        rank: result.rank,
        version: submittedEntry.version,
        scope: submittedEntry.scope,
        entries: result.savedEntries
    });
}

async function readLevelVotes() {
    try {
        const raw = await fs.promises.readFile(LEVEL_VOTES_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.map(LevelVotes.normalizeVote).filter(Boolean);
    } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
    }
}

async function writeLevelVotes(votes) {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    await fs.promises.writeFile(LEVEL_VOTES_FILE, JSON.stringify(votes, null, 2) + '\n');
}

async function handleLevelVoteRequest(req, res) {
    if (req.method === 'GET') {
        const votes = await readLevelVotes();
        sendJson(res, 200, { levels: LevelVotes.summarizeVotes(votes) });
        return;
    }
    if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'GET, POST' });
        res.end('Method not allowed');
        return;
    }
    const payload = await readRequestJson(req);
    const vote = LevelVotes.normalizeVote(payload);
    if (!vote) {
        sendJson(res, 400, { error: 'Invalid level vote' });
        return;
    }
    const saved = await queueLeaderboardWrite(async () => {
        const votes = await readLevelVotes();
        const next = LevelVotes.applyVote(votes, vote);
        if (!next) return null;
        await writeLevelVotes(next);
        return next;
    });
    if (!saved) {
        sendJson(res, 400, { error: 'This stage has enough votes' });
        return;
    }
    sendJson(res, 201, {
        vote: { levelId: vote.levelId, name: vote.name, vote: vote.vote },
        levels: LevelVotes.summarizeVotes(saved)
    });
}

async function handleRunRequest(req, res) {
    if (req.method !== 'POST' && req.method !== 'PATCH') {
        res.writeHead(405, { Allow: 'POST, PATCH' });
        res.end('Method not allowed');
        return;
    }

    const payload = await readRequestJson(req);

    if (req.method === 'PATCH') {
        const completion = completeRunToken(payload);
        if (!completion.ok) {
            sendJson(res, 400, { error: completion.error });
            return;
        }

        sendJson(res, 200, {
            runId: completion.runId,
            version: completion.version,
            scope: completion.scope,
            timeMs: completion.timeMs,
            score: completion.score,
            kills: completion.kills,
            accuracy: completion.accuracy,
            continues: completion.continues,
            completedAt: new Date(completion.completedAt).toISOString()
        });
        return;
    }

    const clientKey = getClientKey(req);
    if (!allowRunRequest(clientKey)) {
        sendJson(res, 429, { error: 'Too many run requests' });
        return;
    }

    const version = sanitizeGameVersion(payload.version);
    const scope = sanitizeLeaderboardScope(payload.scope);
    const runId = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = now + runTokenTtlMs(scope, catalogForRun(scope, version));
    activeRuns.set(runId, {
        version,
        scope,
        clientKey,
        startedAt: now,
        expiresAt,
        completedAt: null,
        score: null,
        kills: null,
        accuracy: null
    });
    pruneExpiredRuns();

    sendJson(res, 201, {
        runId,
        version,
        scope,
        startedAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAt).toISOString()
    });
}

function inspectRunToken(payload) {
    const runId = typeof payload.runId === 'string' ? payload.runId : '';
    const requestedVersion = sanitizeGameVersion(payload.version);
    const requestedScope = sanitizeLeaderboardScope(payload.scope);
    const run = activeRuns.get(runId);

    if (!run) return { ok: false, error: 'Invalid or expired run token' };
    if (run.version !== requestedVersion) return { ok: false, error: 'Run token version mismatch' };
    if (run.scope !== requestedScope) return { ok: false, error: 'Run token scope mismatch' };
    if (!run.completedAt) {
        if (Date.now() > run.expiresAt) {
            activeRuns.delete(runId);
            return { ok: false, error: 'Run token expired' };
        }
        return { ok: false, error: 'Run is not complete' };
    }
    if (!Number.isFinite(run.score) || !Number.isFinite(run.kills) || !Number.isFinite(run.accuracy)) {
        return { ok: false, error: 'Run is missing locked stats' };
    }

    return {
        ok: true,
        runId,
        version: run.version,
        scope: run.scope,
        startedAt: run.startedAt,
        completedAt: run.completedAt,
        timeMs: run.completedAt - run.startedAt,
        score: run.score,
        kills: run.kills,
        accuracy: run.accuracy,
        continues: run.continues || 0
    };
}

function markRunTokenUsed(runId) {
    const run = activeRuns.get(runId);
    if (!run || !run.completedAt) {
        return { ok: false, error: 'Invalid or expired run token' };
    }
    // Completed tokens stay usable for the name-submit window; expiry is
    // enforced by pruneExpiredRuns, not here.
    activeRuns.delete(runId);
    return { ok: true };
}

function completeRunToken(payload) {
    const runId = typeof payload.runId === 'string' ? payload.runId : '';
    const requestedVersion = sanitizeGameVersion(payload.version);
    const requestedScope = sanitizeLeaderboardScope(payload.scope);
    const run = activeRuns.get(runId);
    const now = Date.now();

    if (!run) return { ok: false, error: 'Invalid or expired run token' };
    if (run.version !== requestedVersion) return { ok: false, error: 'Run token version mismatch' };
    if (run.scope !== requestedScope) return { ok: false, error: 'Run token scope mismatch' };

    // Already completed: return locked stats even after TTL; do not accept a rewrite.
    if (run.completedAt) {
        if (!Number.isFinite(run.score) || !Number.isFinite(run.kills) || !Number.isFinite(run.accuracy)) {
            return { ok: false, error: 'Run is missing locked stats' };
        }

        return {
            ok: true,
            runId,
            version: run.version,
            scope: run.scope,
            completedAt: run.completedAt,
            timeMs: run.completedAt - run.startedAt,
            score: run.score,
            kills: run.kills,
            accuracy: run.accuracy,
            continues: run.continues || 0
        };
    }

    if (now > run.expiresAt) {
        activeRuns.delete(runId);
        return { ok: false, error: 'Run token expired' };
    }

    const completedAt = now;
    const timeMs = completedAt - run.startedAt;
    if (!isPlausibleTime(timeMs, run.scope, catalogForRun(run.scope, run.version))) {
        return { ok: false, error: 'Implausible run completion time' };
    }

    const stats = parseRunStats(payload);
    if (!stats) {
        return { ok: false, error: 'Invalid run stats' };
    }
    if (!isPlausibleCompletedRun({ timeMs, scope: run.scope, version: run.version, ...stats })) {
        return { ok: false, error: 'Implausible run stats' };
    }

    run.completedAt = completedAt;
    run.score = stats.score;
    run.kills = stats.kills;
    run.accuracy = stats.accuracy;
    run.continues = stats.continues;

    return {
        ok: true,
        runId,
        version: run.version,
        scope: run.scope,
        completedAt,
        timeMs,
        score: stats.score,
        kills: stats.kills,
        accuracy: stats.accuracy,
        continues: stats.continues
    };
}

function parseRunStats(payload) {
    if (!payload || typeof payload !== 'object') return null;

    const score = Math.round(Number(payload.score));
    const kills = Math.round(Number(payload.kills));
    const accuracy = Math.round(Number(payload.accuracy));
    const continues = Number(payload.continues ?? 0);

    if (!Number.isFinite(score) || score < 0 || score > 1000000) return null;
    if (!Number.isFinite(kills) || kills < 0 || kills > 10000) return null;
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) return null;
    if (!Number.isInteger(continues) || continues < 0 || continues > 3) return null;

    return { score, kills, accuracy, continues };
}

function pruneExpiredRuns() {
    const now = Date.now();
    activeRuns.forEach((run, runId) => {
        // Keep completed-but-unused tokens so the player can still POST a name
        // after completion. Use the scope's dynamic TTL so long campaigns are
        // not truncated by the 15-minute default.
        if (!run.completedAt && now > run.expiresAt) {
            activeRuns.delete(runId);
            return;
        }
        if (run.completedAt && now > run.completedAt + runTokenTtlMs(run.scope, catalogForRun(run.scope, run.version))) {
            activeRuns.delete(runId);
        }
    });

    const windowStart = now - RUN_REQUEST_WINDOW_MS;
    runRequestLog.forEach((timestamps, clientKey) => {
        const recent = timestamps.filter(timestamp => timestamp > windowStart);
        if (recent.length) {
            runRequestLog.set(clientKey, recent);
        } else {
            runRequestLog.delete(clientKey);
        }
    });
}


function getClientKey(req) {
    // Only honor X-Forwarded-For when explicitly behind a trusted reverse proxy.
    // Otherwise clients can spoof the header and bypass the run rate limit.
    if (process.env.TRUST_PROXY === '1') {
        const forwardedFor = String(req.headers['x-forwarded-for'] || '')
            .split(',')[0]
            .trim();
        if (forwardedFor) return forwardedFor;
    }

    return req.socket.remoteAddress || 'unknown';
}

function allowRunRequest(clientKey) {
    const now = Date.now();
    const windowStart = now - RUN_REQUEST_WINDOW_MS;
    const recent = (runRequestLog.get(clientKey) || [])
        .filter(timestamp => timestamp > windowStart);

    if (recent.length >= RUN_REQUEST_LIMIT) {
        runRequestLog.set(clientKey, recent);
        return false;
    }

    recent.push(now);
    runRequestLog.set(clientKey, recent);
    return true;
}

function getRequestVersion(req) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    return sanitizeGameVersion(url.searchParams.get('version'));
}

function getRequestScope(req) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    return sanitizeLeaderboardScope(url.searchParams.get('scope'));
}

function queueLeaderboardWrite(task) {
    const nextWrite = leaderboardWriteQueue.then(task, task);
    leaderboardWriteQueue = nextWrite.catch(() => {});
    return nextWrite;
}

const server = http.createServer((req, res) => {
    const rawUrl = typeof req.url === 'string' ? req.url : '/';
    const pathOnly = rawUrl.split('?')[0];
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(pathOnly);
    } catch (err) {
        res.writeHead(400);
        res.end('Bad request');
        return;
    }

    const requestPath = decodedPath === '/' ? '/index.html' : decodedPath;
    if (requestPath === '/api/run') {
        handleRunRequest(req, res).catch(err => {
            if (!res.headersSent) {
                const status = err.statusCode || 500;
                // Avoid leaking filesystem internals on unexpected 500s.
                sendJson(res, status, { error: status === 500 ? 'Server error' : (err.message || 'Server error') });
            }
        });
        return;
    }

    if (requestPath === '/api/level-votes') {
        handleLevelVoteRequest(req, res).catch(err => {
            if (!res.headersSent) {
                const status = err.statusCode || 500;
                sendJson(res, status, { error: status === 500 ? 'Server error' : (err.message || 'Server error') });
            }
        });
        return;
    }

    if (requestPath === '/api/leaderboard') {
        handleLeaderboardRequest(req, res).catch(err => {
            if (!res.headersSent) {
                const status = err.statusCode || 500;
                sendJson(res, status, { error: status === 500 ? 'Server error' : (err.message || 'Server error') });
            }
        });
        return;
    }

    if (!isPublicRequest(requestPath)) {
        res.writeHead(404);
        res.end('File not found');
        return;
    }

    const filePath = path.resolve(PUBLIC_ROOT, `.${requestPath}`);
    const relativePath = path.relative(PUBLIC_ROOT, filePath);

    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        res.writeHead(403);
        res.end('Access forbidden');
        return;
    }

    fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) {
            res.writeHead(404);
            res.end('File not found');
            return;
        }

        let contentType = 'text/plain';
        const ext = path.extname(filePath);
        switch (ext) {
            case '.html': contentType = 'text/html'; break;
            case '.css': contentType = 'text/css'; break;
            case '.js': contentType = 'application/javascript'; break;
            case '.mjs': contentType = 'application/javascript'; break;
            case '.json': contentType = 'application/json'; break;
            case '.webp': contentType = 'image/webp'; break;
            case '.avif': contentType = 'image/avif'; break;
            case '.svg': contentType = 'image/svg+xml'; break;
            case '.ogg': contentType = 'audio/ogg'; break;
            case '.mp3': contentType = 'audio/mpeg'; break;
            case '.wav': contentType = 'audio/wav'; break;
            case '.m4a': contentType = 'audio/mp4'; break;
            case '.woff': contentType = 'font/woff'; break;
            case '.woff2': contentType = 'font/woff2'; break;
            case '.png': contentType = 'image/png'; break;
            case '.jpg':
            case '.jpeg': contentType = 'image/jpeg'; break;
            default: contentType = 'text/plain';
        }

        const etag = '"' + stat.size + '-' + stat.mtimeMs + '"';
        const headers = { 'Content-Type': contentType, 'Cache-Control': 'no-cache', ETag: etag };
        if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, headers);
            res.end();
            return;
        }
        res.writeHead(200, { ...headers, 'Content-Length': stat.size });
        if (req.method === 'HEAD') { res.end(); return; }
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => res.destroy());
        res.on('close', () => stream.destroy());
        stream.pipe(res);
    });
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Start with a different port, for example: PORT=4001 node server.js`);
        process.exit(1);
    }

    throw err;
});

build().then(() => {
    server.listen(PORT, HOST, () => {
        console.log(`NovaWing running at http://${HOST}:${PORT}`);
        console.log(`🎮 From Windows: http://localhost:${PORT}`);
    });
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
