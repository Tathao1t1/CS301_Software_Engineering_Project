import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { skipOneDay } from './stack.ts'

// The questions in backend/scripts/e2e_seed.py.
const CARDS = [
  { question: 'In which order does a stack remove its items?', gap: 'last in, first out', answer: 'Last in, first out' },
  { question: 'Which operation adds an item to a stack?', gap: 'push', answer: 'Push' },
]

const newEmail = () => `learner-${randomUUID()}@example.com`

/** Signs in through the app's Google button, with a new account in the emulator's pop-up. */
async function signIn(page: Page, email: string) {
  // The pop-up's styling comes from a public CDN; without it the page works the same, sooner.
  await page.context().route('https://unpkg.com/**', (route) => route.abort())
  await page.goto('/')
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: /Google/ }).click()
  const popup = await popupOpened
  await popup.waitForLoadState() // its buttons do nothing until its script has run
  await popup.locator('.js-new-account').click()
  await popup.locator('#email-input').fill(email)
  await popup.locator('#display-name-input').fill('Test Learner')
  await popup.locator('#sign-in').click()
  await expect(page.getByRole('heading', { name: 'Hi, Test Learner!' })).toBeVisible()
}

async function submitJoinForm(page: Page, courseCode: string) {
  await page.getByLabel('University code').fill('FUV')
  await page.getByLabel('Student ID').fill('2400999')
  await page.getByLabel('Course code').fill(courseCode)
  await page.getByRole('button', { name: 'Join course' }).click()
}

async function joinCourse(page: Page) {
  await page.getByRole('button', { name: 'Join a course' }).first().click()
  await submitJoinForm(page, 'CS201')
  await expect(page.getByRole('heading', { name: 'Data Structures & Algorithms' })).toBeVisible()
}

/** The card on screen; the app shuffles them. */
async function shownCard(page: Page) {
  const question = (text: string) => page.getByText(text).first()
  await expect(question(CARDS[0].question).or(question(CARDS[1].question)).first()).toBeVisible()
  return (await question(CARDS[0].question).isVisible()) ? CARDS[0] : CARDS[1]
}

/** Starts the topic and learns both cards: read, fill the gap, then type each from memory. */
async function learnTopic(page: Page) {
  await page.getByRole('button', { name: 'Start topic' }).and(page.locator(':enabled')).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Got it, test me' }).click()

  for (const _ of CARDS) {
    await expect(page.getByText('Tap the missing words')).toBeVisible()
    const card = await shownCard(page)
    // The options are numbered: "1 push".
    await page.getByRole('button', { name: new RegExp(`^\\d\\s*${card.gap}$`) }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
  }
  for (const [i] of CARDS.entries()) {
    const card = await shownCard(page)
    await page.getByLabel('Your answer').fill(card.answer)
    await page.getByRole('button', { name: 'Check' }).click()
    await expect(page.getByText(`${i + 1} of 2 learned`)).toBeVisible()
    await page.getByRole('button', { name: 'Continue' }).click()
  }
  await expect(page.getByRole('heading', { name: '2 questions learned' })).toBeVisible()
  await expect(page.getByText('Next review: Tomorrow')).toBeVisible()
}

async function startReviewTheNextDay(page: Page, email: string) {
  skipOneDay(email)
  await page.reload() // also shows that the learner stays signed in
  await expect(page.getByText('Review 2 cards')).toBeVisible()
  await page.getByRole('button', { name: 'Start today’s session' }).click()
}

test('a new learner signs in, joins a course, learns a topic and reviews it the next day', async ({ page }) => {
  const email = newEmail()
  await signIn(page, email)
  await joinCourse(page)
  await learnTopic(page)
  await startReviewTheNextDay(page, email)

  for (const [i] of CARDS.entries()) {
    await expect(page.getByText(`${i + 1} of 2`)).toBeVisible()
    const card = await shownCard(page)
    await page.getByLabel('Type your answer from memory').fill(card.answer)
    await page.getByRole('button', { name: 'Check answer' }).click()
    await expect(page.getByText('Your answer matches the target answer.')).toBeVisible()
    await page.getByRole('button', { name: 'Good' }).click()
  }

  await expect(page.getByText('Session complete')).toBeVisible()
  // SM-2's second interval is 6 days.
  await expect(page.getByRole('group').filter({ hasText: 'in 6 days' })).toContainText('2 cards')
})

test('a forgotten card comes back tomorrow, and an ungraded answer is marked by the learner', async ({ page }) => {
  const email = newEmail()
  await signIn(page, email)
  await joinCourse(page)
  await learnTopic(page)
  await startReviewTheNextDay(page, email)

  await page.getByRole('button', { name: 'I don’t know' }).click()
  await expect(page.getByText('Not quite', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()

  // Not an exact match, and this stack has no grader, so the learner compares and decides (D31).
  await expect(page.getByText('2 of 2')).toBeVisible()
  await page.getByLabel('Type your answer from memory').fill('my own words')
  await page.getByRole('button', { name: 'Check answer' }).click()
  await expect(page.getByText('The AI couldn’t grade this time')).toBeVisible()
  await page.getByRole('button', { name: 'I was right' }).click()
  await page.getByRole('button', { name: 'Good' }).click()

  await expect(page.getByText('Session complete')).toBeVisible()
  await expect(page.getByRole('group').filter({ hasText: 'Tomorrow' })).toContainText('1 card')
  await expect(page.getByRole('group').filter({ hasText: 'in 6 days' })).toContainText('1 card')
})

test('a wrong course code is explained and can be corrected', async ({ page }) => {
  await signIn(page, newEmail())
  await page.getByRole('button', { name: 'Join a course' }).first().click()
  await submitJoinForm(page, 'CS999')

  await expect(page.getByRole('alert')).toContainText('CS999')
  await expect(page.getByLabel('Student ID')).toHaveValue('2400999')

  await page.getByLabel('Course code').fill('CS201')
  await page.getByRole('button', { name: 'Join course' }).click()
  await expect(page.getByRole('heading', { name: 'Data Structures & Algorithms' })).toBeVisible()
})

test('after signing out, another learner on the same browser sees none of the first one’s courses', async ({ page }) => {
  await signIn(page, newEmail())
  await joinCourse(page)
  await page.getByRole('button', { name: 'Account', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sign in to SnowLearning' })).toBeVisible()

  await signIn(page, newEmail())
  await expect(page.getByText('Join your university course with its code')).toBeVisible()
  await expect(page.getByText('Data Structures & Algorithms')).toHaveCount(0)
})

test('a learner leaves a course from its ⋯ menu and finds it back after joining again', async ({ page }) => {
  await signIn(page, newEmail())
  await joinCourse(page)
  await page.getByRole('button', { name: 'All courses' }).click()

  await page.getByRole('button', { name: 'More options for CS201' }).click()
  await page.getByRole('menuitem', { name: /Leave course/ }).click()
  await expect(page.getByRole('heading', { name: 'Leave CS201?' })).toBeVisible()
  await page.getByRole('button', { name: 'Stay in course' }).click()
  await expect(page.getByRole('button', { name: 'Open Data Structures & Algorithms' })).toBeVisible()

  await page.getByRole('button', { name: 'More options for CS201' }).click()
  await page.getByRole('menuitem', { name: /Leave course/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Leave course' }).click()
  await expect(page.getByText('You left CS201.')).toBeVisible()
  await expect(page.getByText('Data Structures & Algorithms')).toHaveCount(0)

  // With no course left, Courses opens the join form.
  await submitJoinForm(page, 'CS201')
  await expect(page.getByRole('heading', { name: 'Data Structures & Algorithms' })).toBeVisible()
})
