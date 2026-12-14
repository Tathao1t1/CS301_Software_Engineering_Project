import type { components } from '../api/schema'

export type Course = components['schemas']['Course']
export type CourseTopic = components['schemas']['CourseTopic']

/** Where an item lives: every item is under a course topic or the course's General Review (D56). */
export type Place = { course: Course; topic: CourseTopic }

export function placesByTopic(courses: Course[]): Map<string, Place> {
  const places = new Map<string, Place>()
  for (const course of courses) {
    for (const topic of course.topics) places.set(topic.id, { course, topic })
  }
  return places
}

export function placeLabel(place: Place | undefined): string {
  return place ? `${place.course.course_code} · ${place.topic.name}` : 'Unknown topic'
}

export function generalReview(course: Course): CourseTopic | undefined {
  return course.topics.find((topic) => topic.is_general_review)
}

/** Practice is either learning cards never answered (new) or reviewing cards that are due (D69). */
export type PracticeMode = 'learn' | 'review'

/** The next thing to do in a topic, shown as one button: learn its new cards, else review its due ones. */
export type NextStep = { label: string; run: () => void }

/** The language a learner reads a course's questions in (D77). */
export type Language = Course['language']

/** How a word list's language pair reads: "Chinese – Vietnamese", "English – English". */
export function languageLabel(courseCode: string, language: Language): string {
  const from = courseCode.startsWith('HSK') ? 'Chinese' : 'English'
  return `${from} – ${language === 'vi' ? 'Vietnamese' : 'English'}`
}

/** Word lists: HSK red, IELTS blue, everywhere a list's tile appears. */
export const wordListTone = (code: string): 'red' | 'blue' => (code.startsWith('HSK') ? 'red' : 'blue')

const UNIVERSITY_TONES = ['yellow', 'green', 'blue', 'red'] as const
export type CourseTone = (typeof UNIVERSITY_TONES)[number]

/** Each course's colour, the same on Home and Courses: word lists by list, university courses in turn. */
export function courseTones(courses: Course[]): Map<string, CourseTone> {
  const tones = new Map<string, CourseTone>()
  let next = 0
  for (const course of courses) {
    tones.set(
      course.id,
      course.kind === 'word_list' ? wordListTone(course.course_code) : UNIVERSITY_TONES[next++ % UNIVERSITY_TONES.length],
    )
  }
  return tones
}
