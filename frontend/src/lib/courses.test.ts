import { describe, expect, it } from 'vitest'
import { courseTones, generalReview, languageLabel, placeLabel, placesByTopic, wordListTone } from './courses'
import { makeCourse, makeTopic } from './testFixtures'

describe('TC-FE-05 (SRP) places', () => {
  it('TC-FE-05 maps every topic of every course to its course and topic', () => {
    const [latches, adders, part1] = [makeTopic('t1'), makeTopic('t2'), makeTopic('t3')]
    const cs203 = makeCourse('CS203', [latches, adders])
    const hsk1 = makeCourse('HSK1', [part1], 'word_list')

    const places = placesByTopic([cs203, hsk1])

    expect([...places]).toEqual([
      ['t1', { course: cs203, topic: latches }],
      ['t2', { course: cs203, topic: adders }],
      ['t3', { course: hsk1, topic: part1 }],
    ])
  })

  it('TC-FE-05 labels a place "<course_code> · <topic_name>"', () => {
    const topic = makeTopic('t1', { name: 'Latches' })

    const label = placeLabel({ course: makeCourse('CS203', [topic]), topic })

    expect(label).toBe('CS203 · Latches')
  })

  it('TC-FE-05 labels a topic outside the joined courses "Unknown topic"', () => {
    const places = placesByTopic([makeCourse('CS203', [makeTopic('t1')])])

    const label = placeLabel(places.get('not-joined'))

    expect(label).toBe('Unknown topic')
  })
})

describe('TC-FE-05 (SRP) generalReview', () => {
  it('TC-FE-05 finds the flagged topic whatever its name or position', () => {
    const flagged = makeTopic('t2', { name: 'Everything else', is_general_review: true })
    const course = makeCourse('CS203', [makeTopic('t1', { name: 'General Review' }), flagged, makeTopic('t3')])

    const found = generalReview(course)

    expect(found).toBe(flagged)
  })

  it('TC-FE-05 returns undefined for a course without one', () => {
    const course = makeCourse('HSK1', [makeTopic('t1')], 'word_list')

    const found = generalReview(course)

    expect(found).toBeUndefined()
  })
})

describe('TC-FE-05 (SRP) word list language and colour', () => {
  it.each([
    { code: 'HSK1', language: 'en', label: 'Chinese – English' },
    { code: 'HSK1', language: 'vi', label: 'Chinese – Vietnamese' },
    { code: 'IELTS', language: 'en', label: 'English – English' },
    { code: 'IELTS', language: 'vi', label: 'English – Vietnamese' },
  ] as const)('TC-FE-05 $code read in $language is "$label"', ({ code, language, label }) => {
    const shown = languageLabel(code, language)

    expect(shown).toBe(label)
  })

  it.each([
    { code: 'HSK1', tone: 'red' },
    { code: 'HSK7-9', tone: 'red' },
    { code: 'IELTS', tone: 'blue' },
  ])('TC-FE-05 the $code word list is $tone', ({ code, tone }) => {
    const shown = wordListTone(code)

    expect(shown).toBe(tone)
  })

  it('TC-FE-05 cycles four colours over university courses, and word lists do not use up a turn', () => {
    const courses = [
      makeCourse('HSK1', [], 'word_list'),
      makeCourse('CS201'),
      makeCourse('CS203'),
      makeCourse('IELTS', [], 'word_list'),
      makeCourse('CS301'),
      makeCourse('CS311'),
      makeCourse('ECON101'),
    ]

    const tones = courseTones(courses)

    expect(Object.fromEntries(tones)).toEqual({
      'course-HSK1': 'red',
      'course-IELTS': 'blue',
      'course-CS201': 'yellow',
      'course-CS203': 'green',
      'course-CS301': 'blue',
      'course-CS311': 'red',
      'course-ECON101': 'yellow', // fifth university course: back to the first colour
    })
  })
})
