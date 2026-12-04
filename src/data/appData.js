export const cities = ['Casablanca', 'Rabat', 'Marrakech', 'Tangier']

// App-level locker-room channels every deployment starts with. These are real
// rooms users chat in, not demo content, so they are created on first boot.
export const defaultChannels = [
  {
    id: 'c-find-a-sub',
    slug: '#find-a-sub',
    name: 'find-a-sub',
    description: 'Last-minute subs, ringers and emergency keepers',
    members: 1842,
  },
  {
    id: 'c-tournaments',
    slug: '#local-tournaments',
    name: 'local-tournaments',
    description: 'Fixtures, cups and 5-a-side leagues around the city',
    members: 964,
  },
  {
    id: 'c-match-talk',
    slug: '#match-talk',
    name: 'match-talk',
    description: 'Tactics, rants and post-match analysis',
    members: 3210,
  },
]
