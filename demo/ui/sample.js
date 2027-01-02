// Synthetic, read-only fixtures for the desktop rendering check. No credentials or Steam traffic.
function sampleAccounts() {
    return ['Gündüz', 'Gece'].map((label, index) => {
        const now = Date.now();
        const library = ['Portal 2', 'Team Fortress 2', 'Counter-Strike 2', 'Stardew Valley', 'Terraria', 'Half-Life 2', 'Celeste', 'Hades'].map((name, i) => ({
            appid: 100 + i, name, playtimeMinutes: [150, 255, 125, 430, 0, 0, 80, 900][i], waitReason: i < 2 ? 'active' : i === 2 ? 'goal' : 'group',
            waitGroup: 2, playtimeDeltaMinutes: i < 2 ? 5 : null, measuredAt: i < 2 ? now : null
        }));
        return { name: 'sample' + index, label, status: 'farming', connectedSince: new Date(now - 3600000), mode: 'hours', sample: true,
            gamesPlaying: [100, 101], library, priorityGames: [100], eligiblePriorityCount: 1, eligibleGameCount: 7,
            queue: [[100, 101], [100, 103, 104]], nextGames: [100, 103, 104], batchCount: 2, batchIndex: 0, rotationMinutes: 30,
            nextBatchAt: now + 1200000, lastReportedAt: now, libraryCheckedAt: now, cardQueue: [{ appid: 100, name: 'Portal 2', remaining: 2 }],
            cardCheckedAt: now, cardStatus: 'ready', manualGames: [], achievements: { 100: { unlocked: 18, total: 40 } }, gameOrder: [],
            hourGoals: { 100: 240, 101: 300, 102: 120 }, completedGoalIds: [102], goalPace: { 100: 30, 101: 60 }, events: [], balancedRotation: true
        };
    });
}
