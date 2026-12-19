export const cities = ['Casablanca', 'Rabat', 'Marrakech', 'Tangier']

// App-level locker-room channels every deployment starts with. These are real
// rooms users chat in, not demo content, so they are created on first boot.
// Demo groups with invite codes
export const defaultGroups = [
  {
    id: 'group-casa-kings',
    name: 'Casablanca Kings',
    invite_code: 'CASA-8F2K',
    created_by: 'player-1',
  },
  {
    id: 'group-maarif-ballers',
    name: 'Maarif Ballers',
    invite_code: 'MB-3G7K',
    created_by: 'player-2',
  },
]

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
