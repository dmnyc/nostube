import { fireEvent, render, screen } from '@testing-library/react'
import { EventStore } from 'applesauce-core'
import { EventStoreProvider } from 'applesauce-react'
import { describe, expect, it, vi } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey, nip19, type NostrEvent } from 'nostr-tools'
import { TimelineMarkers } from './TimelineMarkers'

const BOB_SECRET = generateSecretKey()
const BOB_PUBKEY = getPublicKey(BOB_SECRET)
const BOB_NPUB = nip19.npubEncode(BOB_PUBKEY)
const NUMERIC_PUBKEY = getPublicKey(generateSecretKey())
const CAROL_PUBKEY = getPublicKey(generateSecretKey())
const CAROL_NPUB = nip19.npubEncode(CAROL_PUBKEY)

vi.mock('../hooks/useProfile', () => ({
  useProfile: ({ pubkey }: { pubkey: string }) => {
    if (pubkey === 'alice') {
      return { display_name: 'Alice', picture: 'https://img.example/alice.jpg' }
    }
    if (pubkey === BOB_PUBKEY) {
      return { display_name: 'Bob :bolt: ⚡' }
    }
    if (pubkey === CAROL_PUBKEY) {
      return { name: 'Carol 🦊' }
    }
    if (pubkey === NUMERIC_PUBKEY) {
      return { name: 420 }
    }
    return undefined
  },
}))

vi.mock('../hooks/useImageCascade', () => ({
  useImageCascade: ({ src }: { src?: string }) => ({
    src: src ?? null,
    onError: () => undefined,
    onLoad: () => undefined,
  }),
}))

vi.mock('nostr-tools/nip57', () => ({
  getSatoshisAmountFromBolt11: (invoice: string) => {
    const match = invoice.match(/^lnbc(\d+)/)
    return match ? Number(match[1]) : 0
  },
}))

const makeZap = ({
  id,
  amount,
  comment,
  timestamp,
  created_at = 1_700_000_000,
  senderPubkey = 'alice',
  extraTags = [],
}: {
  id: string
  amount: number
  comment: unknown
  timestamp?: number
  created_at?: number
  senderPubkey?: string
  extraTags?: unknown[][]
}): NostrEvent => ({
  id,
  pubkey: 'sender',
  created_at,
  kind: 9735,
  content: '',
  sig: '',
  tags: [
    ['bolt11', `lnbc${amount}`],
    [
      'description',
      JSON.stringify({
        pubkey: senderPubkey,
        content: comment,
        tags: [
          ...(timestamp === undefined ? [] : [['timestamp', String(timestamp)]]),
          ...extraTags,
        ],
      }),
    ],
  ],
})

const markers = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.absolute.bottom-0'))

describe('TimelineMarkers', () => {
  it('clusters nearby zaps and seeks to the average timestamp on click', () => {
    const onSeekToMarker = vi.fn()
    const zaps = [
      makeZap({ id: 'a', amount: 2_000, comment: 'Great', timestamp: 25 }),
      makeZap({ id: 'b', amount: 1_000, comment: 'Nice', timestamp: 26 }),
      makeZap({ id: 'c', amount: 500_000, comment: 'Later', timestamp: 80 }),
    ]
    const { container } = render(
      <TimelineMarkers
        duration={100}
        currentTime={10}
        eventId="event-1"
        zaps={zaps}
        onSeekToMarker={onSeekToMarker}
      />
    )

    const rendered = markers(container)
    expect(rendered).toHaveLength(2)
    expect(rendered[0].style.left).toBe('25.5%')
    expect(rendered[1].style.left).toBe('80%')

    fireEvent.click(rendered[0])
    expect(onSeekToMarker).toHaveBeenLastCalledWith(25.5)
    fireEvent.click(rendered[1])
    expect(onSeekToMarker).toHaveBeenLastCalledWith(80)
  })

  it('shows the hovered zap details and reports hover state changes', () => {
    const onMarkerHoverChange = vi.fn()
    const { container } = render(
      <TimelineMarkers
        duration={100}
        currentTime={10}
        eventId="event-1"
        zaps={[
          makeZap({ id: 'a', amount: 2_000, comment: 'Great', timestamp: 25, created_at: 100 }),
          makeZap({ id: 'b', amount: 1_000, comment: 'Nice', timestamp: 80, created_at: 200 }),
        ]}
        onMarkerHoverChange={onMarkerHoverChange}
      />
    )

    const first = markers(container)[0]
    fireEvent.mouseEnter(first)
    expect(onMarkerHoverChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Great')).toBeInTheDocument()
    expect(screen.getByText('First Zap')).toBeInTheDocument()
    expect(screen.getByText(/at 0:25/)).toBeInTheDocument()
    expect(screen.getByText('2k sats')).toBeInTheDocument()

    fireEvent.mouseLeave(first)
    expect(onMarkerHoverChange).toHaveBeenLastCalledWith(false)
  })

  it('resolves nostr:npub, bare npub, and custom emojis in hover and active popups', () => {
    const bobProfileEvent = finalizeEvent(
      {
        kind: 0,
        created_at: 1_700_000_000,
        tags: [['emoji', 'bolt', 'https://cdn.example/bolt.png']],
        content: JSON.stringify({ display_name: 'Bob :bolt: ⚡' }),
      },
      BOB_SECRET
    )
    const store = new EventStore()
    store.add(bobProfileEvent)

    const zap = makeZap({
      id: 'rich-zap',
      amount: 2100,
      senderPubkey: BOB_PUBKEY,
      comment: `Shoutout nostr:${BOB_NPUB} and ${CAROL_NPUB} :fire:`,
      timestamp: 50,
      extraTags: [['emoji', 'fire', 'https://cdn.example/fire.png']],
    })

    const { container } = render(
      <EventStoreProvider eventStore={store}>
        <TimelineMarkers duration={100} currentTime={50} eventId="event-rich" zaps={[zap]} />
      </EventStoreProvider>
    )

    // Active playback pill resolves mentions and custom emoji
    expect(screen.queryByText(/npub1/)).toBeNull()
    expect(screen.getByAltText(':fire:')).toHaveAttribute('src', 'https://cdn.example/fire.png')
    expect(screen.getByAltText(':bolt:')).toHaveAttribute('src', 'https://cdn.example/bolt.png')
    expect(container.textContent).toContain('@Bob')
    expect(container.textContent).toContain('@Carol 🦊')

    // Hover tooltip also resolves sender handle custom emoji, mentions, and comment custom emoji
    fireEvent.mouseEnter(markers(container)[0])
    expect(screen.queryByText(/npub1/)).toBeNull()
    expect(screen.getAllByAltText(':bolt:').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByAltText(':fire:')).toHaveAttribute('src', 'https://cdn.example/fire.png')
  })

  it('survives non-string names, emoji urls, comments and senders', () => {
    const { container } = render(
      <TimelineMarkers
        duration={100}
        currentTime={50}
        eventId="event-1"
        zaps={[
          makeZap({
            id: 'bad-emoji',
            amount: 5_000,
            comment: `:a: nostr:${nip19.npubEncode(NUMERIC_PUBKEY)}`,
            timestamp: 50,
            senderPubkey: NUMERIC_PUBKEY,
            extraTags: [['emoji', 'a', 5]],
          }),
          makeZap({ id: 'bad-comment', amount: 1_000, comment: {}, timestamp: 90 }),
          makeZap({
            id: 'bad-sender',
            amount: 1_000,
            comment: 'x',
            timestamp: 10,
            senderPubkey: 7 as unknown as string,
          }),
        ]}
      />
    )

    expect(container).toHaveTextContent(':a: @420')
    const rendered = markers(container)
    expect(rendered).toHaveLength(2)
    rendered.forEach(marker => fireEvent.mouseEnter(marker))
  })

  it('leaves npub-based addresses as text', () => {
    const comment = `zap ${CAROL_NPUB}@npub.cash`
    const { container } = render(
      <TimelineMarkers
        duration={100}
        currentTime={50}
        eventId="event-1"
        zaps={[makeZap({ id: 'a', amount: 1_000, comment, timestamp: 50 })]}
      />
    )
    expect(container).toHaveTextContent(comment)
  })

  it('shows an active tooltip for the cluster near the current time', () => {
    render(
      <TimelineMarkers
        duration={100}
        currentTime={80}
        eventId="event-1"
        zaps={[makeZap({ id: 'a', amount: 500_000, comment: '', timestamp: 80 })]}
      />
    )

    expect(screen.getByText('First Zap')).toBeInTheDocument()
    expect(screen.getByText('500k sats')).toBeInTheDocument()
  })

  it('formats long timestamps and large zap amounts', () => {
    const { container } = render(
      <TimelineMarkers
        duration={4000}
        currentTime={10}
        eventId="event-1"
        zaps={[makeZap({ id: 'a', amount: 1_000_000, comment: 'Long', timestamp: 3725 })]}
      />
    )

    fireEvent.mouseEnter(markers(container)[0])
    expect(screen.getByText(/at 1:02:05/)).toBeInTheDocument()
    expect(screen.getByText('1M sats')).toBeInTheDocument()
  })

  it('drops malformed zaps and zaps without a usable amount or timestamp', () => {
    const malformedDescription = {
      ...makeZap({ id: 'bad-json', amount: 1000, comment: 'x' }),
      tags: [
        ['bolt11', 'lnbc1000'],
        ['description', '{not-json'],
      ],
    }
    const noBolt11 = {
      ...makeZap({ id: 'no-bolt', amount: 1000, comment: 'x' }),
      tags: [['description', JSON.stringify({ pubkey: 'alice', content: 'x', tags: [] })]],
    }
    const zeroAmount = makeZap({ id: 'zero', amount: 0, comment: 'x', timestamp: 10 })
    const { container } = render(
      <TimelineMarkers
        duration={100}
        currentTime={10}
        eventId="event-1"
        zaps={[malformedDescription, noBolt11, zeroAmount]}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('uses a stable seeded position for zaps without a valid timestamp', () => {
    const zap = makeZap({ id: 'a', amount: 2_000, comment: 'No timestamp', timestamp: 500 })
    const first = render(
      <TimelineMarkers duration={100} currentTime={10} eventId="event-1" zaps={[zap]} />
    )
    const firstLeft = markers(first.container)[0].style.left
    expect(parseFloat(firstLeft)).toBeGreaterThanOrEqual(0)
    expect(parseFloat(firstLeft)).toBeLessThanOrEqual(100)
    first.unmount()

    const second = render(
      <TimelineMarkers duration={100} currentTime={10} eventId="event-1" zaps={[zap]} />
    )
    expect(markers(second.container)[0].style.left).toBe(firstLeft)

    fireEvent.mouseEnter(markers(second.container)[0])
    expect(screen.queryByText(/ at \d/)).toBeNull()
  })

  it('renders nothing without a duration, event id or usable zaps', () => {
    const zap = makeZap({ id: 'a', amount: 2_000, comment: 'Great', timestamp: 25 })
    const noDuration = render(
      <TimelineMarkers duration={0} currentTime={0} eventId="event-1" zaps={[zap]} />
    )
    expect(noDuration.container).toBeEmptyDOMElement()

    const noEvent = render(<TimelineMarkers duration={100} currentTime={0} zaps={[zap]} />)
    expect(noEvent.container).toBeEmptyDOMElement()
  })
})
