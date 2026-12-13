/** Identical completion validation for the Node server and both Pages endpoints. */
const Levels = require('../levels.js');
const Flow = require('../src/level-flow.js');

function leaderboardScopeBase(scope) {
    return String(scope || 'campaign').toLowerCase().replace(/-(easy|normal|hard)$/, '');
}

function parseLeaderboardDifficulty(scope) {
    const cleaned = String(scope || '').toLowerCase();
    if (cleaned.endsWith('-easy')) return 'easy';
    if (cleaned.endsWith('-hard')) return 'hard';
    return 'normal';
}

function sanitizeLeaderboardScope(value) {
    const match = /^(campaign|level-[1-9]\d*)(?:-(easy|normal|hard))?$/.exec(String(value || 'campaign').toLowerCase());
    if (!match) return 'campaign';
    const diff = match[2];
    if (!diff || diff === 'normal') return match[1];
    return match[1] + '-' + diff;
}

function makeLeaderboardScope(base, difficulty) {
    const rawBase = leaderboardScopeBase(base);
    const validBase = /^(campaign|level-[1-9]\d*)$/.test(rawBase) ? rawBase : 'campaign';
    const diff = String(difficulty || 'normal').toLowerCase();
    if (diff === 'easy' || diff === 'hard') return validBase + '-' + diff;
    return validBase;
}

function catalogForRun(scope, version) {
    const catalog = Levels.getEffectiveLevelDefs();
    // A pilot who launched on 1.2 can still finish the three-stage campaign
    // on that version's board after the four-stage release.
    if (leaderboardScopeBase(scope) === 'campaign' && /^1\.2\.\d+$/.test(version)) {
        return catalog.filter(level => level.id <= 3);
    }
    return catalog;
}

function rulesForScope(scope, catalog = Levels.getEffectiveLevelDefs()) {
    const base = leaderboardScopeBase(scope);
    const match = /^level-([1-9]\d*)$/.exec(base);
    const selected = base === 'campaign' ? catalog.filter(level => !level.bonus) : catalog.filter(level => match && level.id === Number(match[1]));
    if (!selected.length) return null;
    const payout = selected.reduce((sum, level) => {
        const reward = Flow.totals(level);
        return { score: sum.score + reward.score, kills: sum.kills + reward.kills };
    }, { score: 0, kills: 0 });
    const campaignScale = base === 'campaign' ? Math.max(1, selected.length / 3) : 1;
    const drops = selected.reduce((sum, level) => sum + (level.segments && level.segments.length
        ? level.segments.reduce((count, segment) => count + (segment.powerups || level.powerups || []).length, 0)
        : (level.powerups || []).length), 0);
    return {
        bossScore: payout.score, bossKills: payout.kills,
        minTimeMs: 24000, maxTimeMs: 600000 * campaignScale,
        maxKills: Math.ceil(300 * campaignScale), maxKillScore: 250,
        maxPowerupScore: Math.max(6000, drops * 250), minMsPerKill: 200
    };
}

function isPlausibleTime(timeMs, scope, catalog) {
    const rules = rulesForScope(scope, catalog);
    return Boolean(rules && Number.isFinite(timeMs) && timeMs >= rules.minTimeMs && timeMs <= rules.maxTimeMs);
}

function runTokenTtlMs(scope, catalog) {
    const rules = rulesForScope(scope, catalog);
    return Math.max(15 * 60 * 1000, (rules ? rules.maxTimeMs : 0) + 5 * 60 * 1000);
}

function isPlausibleCompletedRun(entry, catalog) {
    if (!entry) return false;
    const rules = rulesForScope(entry.scope, catalog || catalogForRun(entry.scope, entry.version));
    if (!rules || !Number.isFinite(entry.timeMs) || !Number.isInteger(entry.score) || !Number.isInteger(entry.kills)) return false;
    if (entry.timeMs < rules.minTimeMs || entry.timeMs > rules.maxTimeMs) return false;
    if (entry.kills < rules.bossKills || entry.kills > rules.maxKills || entry.score < rules.bossScore) return false;
    if (entry.kills > Math.floor(entry.timeMs / rules.minMsPerKill) + 1) return false;
    const regularKills = entry.kills - rules.bossKills;
    return entry.score <= rules.bossScore + regularKills * rules.maxKillScore + rules.maxPowerupScore;
}

module.exports = {
    catalogForRun,
    rulesForScope,
    isPlausibleTime,
    isPlausibleCompletedRun,
    runTokenTtlMs,
    sanitizeLeaderboardScope,
    leaderboardScopeBase,
    parseLeaderboardDifficulty,
    makeLeaderboardScope
};
