/** Whether an untrusted tag is a usable NIP-30 `["emoji", shortcode, url]` tag. */
export function isEmojiTag(tag: unknown): tag is [string, string, string, ...string[]] {
  return (
    Array.isArray(tag) &&
    tag[0] === 'emoji' &&
    typeof tag[1] === 'string' &&
    tag[1] !== '' &&
    typeof tag[2] === 'string' &&
    tag[2] !== ''
  )
}
