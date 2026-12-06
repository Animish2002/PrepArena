import { describe, expect, it } from 'vitest'
import { findTopic, ROADMAP, SUBJECT_IDS, summariseTopicQuestions, type QuestionStatRow } from '@preParena/shared'
import { allProblems } from './scripts/seedProblems'
import { allJavaProblems } from './scripts/seedJava'
import { allOopsProblems } from './scripts/seedOops'
import { allSpringProblems } from './scripts/seedSpring'
import { allSqlTheoryProblems } from './scripts/seedSqlTheory'
import { allSqlCodingProblems } from './scripts/seedSqlCoding'
import { allJavaScriptProblems } from './scripts/seedJavaScript'
import { allJavaScriptMoreProblems } from './scripts/seedJavaScriptMore'
import { allReactProblems } from './scripts/seedReact'
import { allReactMoreProblems } from './scripts/seedReactMore'
import { allAngularProblems } from './scripts/seedAngular'
import { allAngularMoreProblems } from './scripts/seedAngularMore'
import { allRxjsProblems } from './scripts/seedRxjs'
import { allRxjsMoreProblems } from './scripts/seedRxjsMore'
import { allSystemDesignProblems } from './scripts/seedSystemDesign'
import { allSystemDesignMoreProblems } from './scripts/seedSystemDesignMore'
import { allDsaTheoryProblems } from './scripts/seedDsaTheory'
import { nextTopicState } from './services/roadmap'

// Every problem that the seed scripts put into the question bank
const seeded = [
  allProblems,
  allJavaProblems,
  allOopsProblems,
  allSpringProblems,
  allSqlTheoryProblems,
  allSqlCodingProblems,
  allJavaScriptProblems,
  allJavaScriptMoreProblems,
  allReactProblems,
  allReactMoreProblems,
  allAngularProblems,
  allAngularMoreProblems,
  allRxjsProblems,
  allRxjsMoreProblems,
  allSystemDesignProblems,
  allSystemDesignMoreProblems,
  allDsaTheoryProblems,
].flat() as { subject?: string | null; topic: string }[]

const bankTopics = new Set(seeded.map((p) => `${p.subject ?? 'dsa'}::${p.topic}`))
const topics = ROADMAP.flatMap((track) => track.topics)

describe('roadmap curriculum', () => {
  it('has unique topic and track ids', () => {
    expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length)
    expect(new Set(ROADMAP.map((t) => t.id)).size).toBe(ROADMAP.length)
  })

  it('only references prerequisites that exist', () => {
    const missing = topics.flatMap((t) => (t.prerequisites ?? []).filter((p) => !findTopic(p)).map((p) => `${t.id} → ${p}`))
    expect(missing).toEqual([])
  })

  it('has no prerequisite cycles', () => {
    const state = new Map<string, 'visiting' | 'done'>()
    const visit = (id: string, path: string[]): string[] | null => {
      if (state.get(id) === 'done') return null
      if (state.get(id) === 'visiting') return [...path, id]
      state.set(id, 'visiting')
      for (const p of findTopic(id)?.topic.prerequisites ?? []) {
        const cycle = visit(p, [...path, id])
        if (cycle) return cycle
      }
      state.set(id, 'done')
      return null
    }
    for (const t of topics) expect(visit(t.id, [])).toBeNull()
  })

  it('links only to subject/topic pairs that exist in the question bank', () => {
    const broken = topics.flatMap((t) =>
      (t.questions ?? []).flatMap((link) =>
        link.topics.filter((name) => !bankTopics.has(`${link.subject}::${name}`)).map((name) => `${t.id} → ${link.subject}/${name}`),
      ),
    )
    expect(broken).toEqual([])
  })

  it('uses known subjects for tracks and every topic has content and https docs', () => {
    for (const track of ROADMAP) {
      for (const s of track.subjects) expect(SUBJECT_IDS).toContain(s)
    }
    for (const t of topics) {
      expect(t.keyPoints.length, t.id).toBeGreaterThan(0)
      expect(t.docs.length, t.id).toBeGreaterThan(0)
      for (const d of t.docs) expect(d.url, t.id).toMatch(/^https:\/\//)
    }
  })
})

describe('summariseTopicQuestions', () => {
  const rows: QuestionStatRow[] = [
    { subject: 'java', topic: 'Collections', questionType: 'theory', total: 10, solved: 4 },
    { subject: 'java', topic: 'Collections', questionType: 'mcq', total: 12, solved: 3 },
    { subject: 'java', topic: 'Generics', questionType: 'theory', total: 1, solved: 0 },
  ]

  it('splits theory (interview) from practice and groups per bank topic', () => {
    const summary = summariseTopicQuestions(findTopic('java-collections')!.topic, rows)
    expect(summary.interview).toEqual({ total: 10, solved: 4 })
    expect(summary.practice).toEqual({ total: 12, solved: 3 })
    expect(summary.groups).toEqual([{ subject: 'java', topic: 'Collections', total: 22, solved: 7 }])
  })

  it('returns empty tallies for topics without linked questions', () => {
    const summary = summariseTopicQuestions(findTopic('node-runtime')!.topic, rows)
    expect(summary).toEqual({ interview: { total: 0, solved: 0 }, practice: { total: 0, solved: 0 }, groups: [] })
  })
})

describe('nextTopicState', () => {
  const NOW = 1_700_000_000_000

  it('starts from not_started with empty notes', () => {
    expect(nextTopicState(null, { notes: 'hi' }, NOW)).toEqual({ status: 'not_started', notes: 'hi', completedAt: null })
  })

  it('stamps completedAt when entering completed, and keeps it while completed', () => {
    const done = nextTopicState(null, { status: 'completed' }, NOW)
    expect(done.completedAt).toBe(NOW)
    expect(nextTopicState(done, { notes: 'later' }, NOW + 5).completedAt).toBe(NOW)
  })

  it('clears completedAt when moved back to in_progress', () => {
    const done = nextTopicState(null, { status: 'completed' }, NOW)
    expect(nextTopicState(done, { status: 'in_progress' }, NOW + 5)).toMatchObject({ status: 'in_progress', completedAt: null })
  })

  it('updating notes leaves status alone', () => {
    const started = nextTopicState(null, { status: 'in_progress' }, NOW)
    expect(nextTopicState(started, { notes: 'x' }, NOW).status).toBe('in_progress')
  })
})
