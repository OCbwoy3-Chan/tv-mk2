import {describe, expect, it} from '@jest/globals'

import {fitAvatarCount} from '#/screens/Notifications/components/NotificationItem/Item/avatarRow'

/**
 * Formats the "+N" as the app does in English, compacting thousands.
 */
function formatRemaining(remaining: number) {
  return remaining >= 1000
    ? `+${Math.floor(remaining / 100) / 10}K`
    : `+${remaining}`
}

/*
 * Each avatar takes 44 (36 and a gap of 8). The toggle takes 18 with just
 * the chevron. With a "+N" it takes 22 and 10 for each character of the
 * "+N", e.g. 52 for "+17" and 72 for "+1.2K".
 */
describe('fitAvatarCount', () => {
  it('shows everyone, without a "+N", when they all fit', () => {
    // 6 * 44 + 18 = 282
    expect(
      fitAvatarCount({
        width: 282,
        resolved: 6,
        total: 6,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(6)
  })

  it('makes room for the "+N" once everyone no longer fits', () => {
    // 281 is too narrow for all 6 and the chevron. 5 and "+1" take 262
    expect(
      fitAvatarCount({
        width: 281,
        resolved: 6,
        total: 6,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(5)
    // 261 is too narrow for that, and 4 and "+2" take 218
    expect(
      fitAvatarCount({
        width: 261,
        resolved: 6,
        total: 6,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(4)
  })

  it('always leaves room for the "+N" when some people are unresolved', () => {
    // There's room for all 3 profiles, but 17 more people need the "+N"
    expect(
      fitAvatarCount({
        width: 1000,
        resolved: 3,
        total: 20,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(3)
    // 2 and "+18" take 140, but 3 and "+17" take 184, too wide for 180
    expect(
      fitAvatarCount({
        width: 180,
        resolved: 9,
        total: 20,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(2)
  })

  it('leaves more room for a longer "+N"', () => {
    // 4 and "+16" take 228
    expect(
      fitAvatarCount({
        width: 240,
        resolved: 9,
        total: 20,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(4)
    // 4 and "+1.2K" take 248, but 3 and "+1.2K" take 204
    expect(
      fitAvatarCount({
        width: 240,
        resolved: 9,
        total: 1250,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(3)
  })

  it('checks each count against the "+N" it would show', () => {
    /*
     * 3 leaves "+1K", but 4 leaves "+999", which is a character longer. 4 and
     * "+999" take 238, and 3 and "+1K" take 184
     */
    expect(
      fitAvatarCount({
        width: 238,
        resolved: 9,
        total: 1003,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(4)
    expect(
      fitAvatarCount({
        width: 237,
        resolved: 9,
        total: 1003,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(3)
  })

  it('never shows more than fit, even if that means none', () => {
    expect(
      fitAvatarCount({
        width: 60,
        resolved: 9,
        total: 20,
        hasToggle: true,
        formatRemaining,
      }),
    ).toBe(0)
  })

  it('needs no room for a toggle when there is none', () => {
    // A row about one person: their avatar, 36 wide
    expect(
      fitAvatarCount({
        width: 36,
        resolved: 1,
        total: 1,
        hasToggle: false,
        formatRemaining,
      }),
    ).toBe(1)
  })
})
