import {type AutocompleteProfile} from '#/components/Autocomplete'
import {loginSuggestions, shouldSuggestLoginHandles} from './shared'

function profile(
  handle: AutocompleteProfile['profile']['handle'],
): AutocompleteProfile {
  return {
    type: 'profile',
    key: handle,
    value: `@${handle}`,
    profile: {handle, did: 'did:plc:example'},
  }
}

it('offers real profile completions for partial domains, not the input or stale results', () => {
  const account = profile('xan.lol')
  expect(shouldSuggestLoginHandles('xan.lo')).toBe(true)
  expect(loginSuggestions('xan.lo', [profile('xan.social'), account])).toEqual([
    account,
  ])
})

it('never defaults to a lookalike for a complete domain', () => {
  const other = profile('xan.lol.example.com')
  const exact = profile('xan.lol')
  expect(loginSuggestions('xan.lol', [other])).toEqual([])
  expect(loginSuggestions(' @Xan.LOL ', [other, exact])).toEqual([exact, other])
})

it('does not search for email addresses, DIDs or server URLs', () => {
  for (const identifier of [
    'alice@example.com',
    'did:plc:alice',
    'https://example.com',
  ]) {
    expect(shouldSuggestLoginHandles(identifier)).toBe(false)
  }
})
