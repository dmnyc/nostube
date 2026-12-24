import { expect, it } from 'vitest'
import { isEmojiTag } from './emoji-tag'

it('accepts only emoji tags with a string shortcode and url', () => {
  expect(isEmojiTag(['emoji', 'a', 'https://cdn.example/a.png'])).toBe(true)
  for (const tag of [
    ['emoji', 'a', 5],
    ['emoji', 'a', ''],
    ['emoji', 'a'],
    ['p', 'a', 'b'],
    null,
  ]) {
    expect(isEmojiTag(tag)).toBe(false)
  }
})
