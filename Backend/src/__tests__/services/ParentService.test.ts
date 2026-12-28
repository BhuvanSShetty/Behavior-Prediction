import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ParentService } from '../../services/ParentService.js';
import { userRepository } from '../../repositories/UserRepository.js';
import { sessionRepository } from '../../repositories/SessionRepository.js';

vi.mock('../../repositories/UserRepository.js', () => ({
    userRepository: { findById: vi.fn() },
}));
vi.mock('../../repositories/SessionRepository.js', () => ({
    sessionRepository: { findByDateRange: vi.fn() },
}));

describe('parent weekly session history', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-28T07:00:00Z'));
        vi.clearAllMocks();
    });
    afterEach(() => vi.useRealTimers());

    it('groups the linked child’s sessions by IST day and retains details', async () => {
        vi.mocked(userRepository.findById).mockResolvedValue({ children: ['child-1'] } as never);
        const prediction = { state: 'Normal', confidence: 0.8, addictionRisk: 10 };
        const alerts = { addictionAlert: false, nightGamingAlert: false, playtimeLimitExceeded: false };
        vi.mocked(sessionRepository.findByDateRange).mockResolvedValue([
            { _id: 'earlier', raw: { start: '2026-12-28T00:00:00Z', end: '2026-12-28T00:30:00Z', duration: 30 }, prediction, alerts },
            { _id: 'later', raw: { start: '2026-12-28T02:00:00Z', end: '2026-12-28T02:45:00Z', duration: 45 }, prediction, alerts },
            { _id: 'yesterday', raw: { start: '2026-12-27T17:59:00Z', end: '2026-12-27T18:01:00Z', duration: 2 }, prediction, alerts },
        ] as never);

        const result = await new ParentService().getChildWeeklyPlaytime('parent-1', 'child-1');
        expect(result.dailyBreakdown).toHaveLength(7);
        expect(result.dailyBreakdown[6]).toMatchObject({ min: 75, sessions: [{ id: 'later' }, { id: 'earlier' }] });
        expect(result.dailyBreakdown[5]).toMatchObject({ min: 2, sessions: [{ id: 'yesterday' }] });
        expect(result.dailyBreakdown[6]?.sessions[0]?.prediction).toEqual(prediction);
        expect(vi.mocked(sessionRepository.findByDateRange)).toHaveBeenCalledWith('child-1', expect.any(Date), expect.any(Date), 'raw prediction alerts');
    });

    it('rejects a parent who is not linked to the child', async () => {
        vi.mocked(userRepository.findById).mockResolvedValue({ children: ['another-child'] } as never);
        await expect(new ParentService().getChildWeeklyPlaytime('parent-1', 'child-1')).rejects.toThrow('Not your child');
        expect(sessionRepository.findByDateRange).not.toHaveBeenCalled();
    });
});
