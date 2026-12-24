import { useContext, useMemo, type ReactNode } from 'react'
import { EventStoreContext } from 'applesauce-react'
import { use$ } from 'applesauce-react/hooks'
import { of } from 'rxjs'
import { isEmojiTag } from '@nostube/core/emoji-tag'
import { CustomEmoji } from './CustomEmoji'

const SHORTCODE_REGEX = /:([A-Za-z0-9_-]+)(?=:)/g

/**
 * Renders a user handle with any NIP-30 custom emoji `:shortcode:` tokens
 * defined in their `kind: 0` profile event tags replaced by inline `CustomEmoji` images.
 * Native Unicode emojis are preserved as text.
 */
export function ProfileName({
  name: rawName,
  pubkey,
  emojiTags,
  emojiClassName = '-my-[0.15em] h-[1.25em] max-w-[3em]',
}: {
  name: string
  pubkey?: string
  emojiTags?: string[][]
  emojiClassName?: string
}) {
  // Profile content is untrusted JSON: a `name` may be a number or an object at runtime.
  const name = typeof rawName === 'string' ? rawName : String(rawName ?? '')
  const hasColon = name.includes(':')
  const eventStore = useContext(EventStoreContext)
  const profileEvent = use$(
    () =>
      hasColon && eventStore && pubkey && !emojiTags
        ? eventStore.replaceable(0, pubkey)
        : of(undefined),
    [hasColon, eventStore, pubkey, emojiTags]
  )
  const tags = emojiTags ?? profileEvent?.tags

  const emojis = useMemo(() => {
    if (!hasColon || !tags?.length) return null
    const map = new Map<string, string>()
    for (const tag of tags) {
      if (isEmojiTag(tag)) {
        map.set(tag[1], tag[2])
      }
    }
    return map.size > 0 ? map : null
  }, [hasColon, tags])

  if (!emojis) {
    return <>{name}</>
  }

  const parts: ReactNode[] = []
  const regex = new RegExp(SHORTCODE_REGEX.source, 'g')
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(name)) !== null) {
    const [fullMatch, shortcode] = match
    const url = emojis.get(shortcode)
    if (!url) {
      regex.lastIndex = match.index + 1
      continue
    }
    if (match.index > lastIndex) {
      parts.push(name.slice(lastIndex, match.index))
    }
    const end = match.index + fullMatch.length + 1
    parts.push(
      <CustomEmoji
        key={`emoji-${match.index}`}
        shortcode={shortcode}
        url={url}
        className={emojiClassName}
      />
    )
    lastIndex = end
    regex.lastIndex = end
  }

  if (parts.length === 0) {
    return <>{name}</>
  }
  if (lastIndex < name.length) {
    parts.push(name.slice(lastIndex))
  }

  return <>{parts}</>
}
