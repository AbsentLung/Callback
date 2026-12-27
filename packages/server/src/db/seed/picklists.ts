export const sourceNames = [
  'Greenhouse',
  'Lever',
  'Ashby',
  'HiringCafe',
  'LinkedIn',
  'Indeed',
  'Hacker News',
  'Remotive',
];

export const marketNames = ['Adtech', 'Gambling', 'Crypto', 'Defense', 'Tobacco', 'Fintech'];

export const companySizeRows = [
  { label: 'Startup', minEmployees: 1, maxEmployees: 10 },
  { label: 'Small', minEmployees: 11, maxEmployees: 50 },
  { label: 'Medium', minEmployees: 51, maxEmployees: 250 },
  { label: 'Large', minEmployees: 251, maxEmployees: 1000 },
  { label: 'Enterprise', minEmployees: 1001, maxEmployees: null },
];

export const skillNames = [
  'TypeScript',
  'JavaScript',
  'React',
  'React Native',
  'Node.js',
  'Python',
  'Go',
  'PostgreSQL',
  'AWS',
  'Docker',
  'Kubernetes',
  'GraphQL',
];

export const seedUser = { email: 'joey@example.com', fullName: 'Joey', plan: 'owner' as const };
