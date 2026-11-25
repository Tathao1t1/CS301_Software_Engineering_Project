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
