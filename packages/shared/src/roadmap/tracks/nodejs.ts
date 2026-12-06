import type { RoadmapTrack } from '../types'

const NODE_API = 'https://nodejs.org/api'

export const nodejsTrack: RoadmapTrack = {
  id: 'nodejs',
  title: 'Node.js',
  description: 'The Node runtime, Express backends, and building services that scale.',
  subjects: ['nodejs'],
  topics: [
    {
      id: 'node-runtime',
      title: 'Runtime Architecture',
      summary: 'What Node is made of and why it handles I/O-heavy work well.',
      difficulty: 'intermediate',
      prerequisites: ['js-event-loop'],
      keyPoints: [
        'V8 + libuv; the single JavaScript thread and the libuv thread pool',
        'Which operations use the thread pool (fs, crypto, dns.lookup, zlib)',
        'Why CPU-heavy work blocks every request',
      ],
      docs: [{ title: 'Node.js — Learn', url: 'https://nodejs.org/en/learn' }],
    },
    {
      id: 'node-event-loop',
      title: 'Node.js Event Loop',
      summary: 'The phases of Node’s loop — different from the browser’s.',
      difficulty: 'intermediate',
      prerequisites: ['node-runtime'],
      keyPoints: [
        'Phases: timers, pending callbacks, poll, check, close',
        'process.nextTick vs Promise microtasks vs setImmediate vs setTimeout',
        'Predicting output order for mixed async code',
      ],
      docs: [
        {
          title: 'Node.js — The Event Loop, Timers, and process.nextTick()',
          url: 'https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick',
        },
      ],
    },
    {
      id: 'node-express',
      title: 'Express & Middleware',
      summary: 'Building HTTP APIs with Express and the middleware chain.',
      difficulty: 'beginner',
      prerequisites: ['js-async'],
      keyPoints: [
        'Routing, request/response objects, routers',
        'Middleware order and next(); application vs router middleware',
        'Validation (zod / joi) and consistent error responses',
        'Modern alternatives: Fastify, NestJS, Hono',
      ],
      docs: [
        { title: 'Express — Using middleware', url: 'https://expressjs.com/en/guide/using-middleware.html' },
        { title: 'Express — Routing', url: 'https://expressjs.com/en/guide/routing.html' },
      ],
    },
    {
      id: 'node-auth',
      title: 'Authentication',
      summary: 'Sessions, JWTs and password storage in Node services.',
      difficulty: 'intermediate',
      prerequisites: ['node-express'],
      keyPoints: [
        'Session cookies vs JWT bearer tokens — trade-offs',
        'Hashing passwords with bcrypt / argon2',
        'OAuth 2.0 authorization code flow at a high level',
        'Securing cookies: HttpOnly, Secure, SameSite',
      ],
      docs: [{ title: 'OWASP — Authentication Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html' }],
    },
    {
      id: 'node-db',
      title: 'Database Integration',
      summary: 'Talking to SQL databases from Node efficiently and safely.',
      difficulty: 'intermediate',
      prerequisites: ['node-express', 'db-fundamentals'],
      keyPoints: [
        'Drivers vs query builders vs ORMs (pg, Knex, Prisma, TypeORM)',
        'Connection pooling and why it matters',
        'Parameterised queries and SQL injection',
        'Migrations and transactions',
      ],
      docs: [{ title: 'node-postgres — Pooling', url: 'https://node-postgres.com/features/pooling' }],
    },
    {
      id: 'node-errors',
      title: 'Error Handling',
      summary: 'Keeping a Node process healthy when things go wrong.',
      difficulty: 'intermediate',
      prerequisites: ['node-express'],
      keyPoints: [
        'Operational vs programmer errors',
        'Async errors in Express and a central error middleware',
        'unhandledRejection / uncaughtException and graceful shutdown',
      ],
      docs: [{ title: 'Express — Error handling', url: 'https://expressjs.com/en/guide/error-handling.html' }],
    },
    {
      id: 'node-scaling',
      title: 'Performance & Scalability',
      summary: 'Using every core and handling large data without running out of memory.',
      difficulty: 'advanced',
      prerequisites: ['node-event-loop'],
      keyPoints: [
        'cluster vs worker_threads vs multiple containers',
        'Streams and backpressure for large files and responses',
        'Caching with Redis; profiling CPU and memory',
      ],
      docs: [
        { title: 'Node.js — Worker threads', url: `${NODE_API}/worker_threads.html` },
        { title: 'Node.js — Stream', url: `${NODE_API}/stream.html` },
        { title: 'Node.js — Cluster', url: `${NODE_API}/cluster.html` },
      ],
    },
  ],
}
