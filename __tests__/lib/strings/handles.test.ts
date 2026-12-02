import {
  getFediverseAddress,
  type IsValidHandle,
  profileIdentifier,
  sanitizeHandle,
  validateServiceHandle,
} from '#/lib/strings/handles'

describe('getFediverseAddress', () => {
  it('converts Bridgy Fed handles', () => {
    expect(getFediverseAddress('sterophonick.wetdry.world.ap.brid.gy')).toBe(
      'sterophonick@wetdry.world',
    )
  })

  it('uses bridgyOriginalUrl to resolve dotted usernames', () => {
    expect(
      getFediverseAddress(
        'a.b.example.com.ap.brid.gy',
        'https://social.example.com/@a.b',
      ),
    ).toBe('a.b@example.com')
    expect(
      getFediverseAddress(
        'unnick.synth.download.ap.brid.gy',
        'https://booping.synth.download/@unnick',
      ),
    ).toBe('unnick@synth.download')
  })

  it('falls back to the first label when the URL does not match', () => {
    expect(
      getFediverseAddress(
        'a.b.example.com.ap.brid.gy',
        'https://example.com/users/other',
      ),
    ).toBe('a@b.example.com')
    expect(getFediverseAddress('a.b.example.com.ap.brid.gy', 'nonsense')).toBe(
      'a@b.example.com',
    )
  })

  it('ignores non-bridged and bare bridge handles', () => {
    expect(getFediverseAddress('alice.bsky.social')).toBeUndefined()
    expect(getFediverseAddress('ap.brid.gy')).toBeUndefined()
    expect(getFediverseAddress('user.ap.brid.gy')).toBeUndefined()
    expect(getFediverseAddress('.a.b.ap.brid.gy')).toBeUndefined()
  })

  it('is used by sanitizeHandle', () => {
    expect(
      sanitizeHandle('sterophonick.wetdry.world.ap.brid.gy', '@', false),
    ).toBe('@sterophonick@wetdry.world')
    expect(sanitizeHandle('Alice.bsky.social', '@', false)).toBe(
      '@alice.bsky.social',
    )
  })
})

describe('profileIdentifier', () => {
  it('returns handle when valid', () => {
    expect(
      profileIdentifier({did: 'did:plc:abc', handle: 'alice.bsky.social'}),
    ).toBe('alice.bsky.social')
  })

  it('returns did for handle.invalid', () => {
    expect(
      profileIdentifier({did: 'did:plc:abc', handle: 'handle.invalid'}),
    ).toBe('did:plc:abc')
  })

  it('returns did for malformed handles', () => {
    expect(
      profileIdentifier({did: 'did:plc:abc', handle: 'not a handle'}),
    ).toBe('did:plc:abc')
  })
})

describe('handle validation', () => {
  const valid = [
    ['ali', 'bsky.social'],
    ['alice', 'bsky.social'],
    ['a-lice', 'bsky.social'],
    ['a-----lice', 'bsky.social'],
    ['123', 'bsky.social'],
    ['123456789012345678', 'bsky.social'],
    ['alice', 'custom-pds.com'],
    ['alice', 'my-custom-pds-with-long-name.social'],
    ['123456789012345678', 'my-custom-pds-with-long-name.social'],
  ]
  it.each(valid)(`should be valid: %s.%s`, (handle, service) => {
    const result = validateServiceHandle(handle, service)
    expect(result.overall).toEqual(true)
  })

  const invalid = [
    ['al', 'bsky.social', 'frontLengthNotTooShort'],
    ['-alice', 'bsky.social', 'hyphenStartOrEnd'],
    ['alice-', 'bsky.social', 'hyphenStartOrEnd'],
    ['%%%', 'bsky.social', 'handleChars'],
    ['1234567890123456789', 'bsky.social', 'frontLengthNotTooLong'],
    [
      '1234567890123456789',
      'my-custom-pds-with-long-name.social',
      'frontLengthNotTooLong',
    ],
    ['al', 'my-custom-pds-with-long-name.social', 'frontLengthNotTooShort'],
    ['a'.repeat(300), 'toolong.com', 'totalLength'],
  ] satisfies [string, string, keyof IsValidHandle][]
  it.each(invalid)(
    `should be invalid: %s.%s due to %s`,
    (handle, service, expectedError) => {
      const result = validateServiceHandle(handle, service)
      expect(result.overall).toEqual(false)
      expect(result[expectedError]).toEqual(false)
    },
  )
})
