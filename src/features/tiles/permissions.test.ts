import {isVerifiedTileAuthor} from './permissions'

describe('isVerifiedTileAuthor', () => {
  it('accepts an author with a valid verification', () => {
    expect(
      isVerifiedTileAuthor({
        verifiedStatus: 'valid',
        trustedVerifierStatus: 'none',
      }),
    ).toBe(true)
  })

  it('accepts a trusted verifier', () => {
    expect(
      isVerifiedTileAuthor({
        verifiedStatus: 'none',
        trustedVerifierStatus: 'valid',
      }),
    ).toBe(true)
  })

  it('refuses an unverified author', () => {
    expect(
      isVerifiedTileAuthor({
        verifiedStatus: 'none',
        trustedVerifierStatus: 'none',
      }),
    ).toBe(false)
  })

  it('refuses an author whose verification is invalid', () => {
    expect(
      isVerifiedTileAuthor({
        verifiedStatus: 'invalid',
        trustedVerifierStatus: 'invalid',
      }),
    ).toBe(false)
  })

  it('refuses when the verification is unknown', () => {
    expect(isVerifiedTileAuthor(undefined)).toBe(false)
  })
})
