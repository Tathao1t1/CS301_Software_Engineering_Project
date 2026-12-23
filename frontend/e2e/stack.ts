import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const composeFile = fileURLToPath(new URL('../../docker-compose.e2e.yml', import.meta.url))

/** Runs Docker Compose on the system tests' own stack, never the development one. */
export function compose(...args: string[]): string {
  return execFileSync('docker', ['compose', '-f', composeFile, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
}

/** Makes it "tomorrow" for one learner: their reviews come due a day sooner. Due dates are
 *  calendar days (D48), so this has the same effect as waiting without needing a fake clock. */
export function skipOneDay(email: string): void {
  if (!/^[\w.-]+@example\.com$/.test(email)) throw new Error(`Not a test account: ${email}`)
  const sql = `UPDATE review_states SET due_on = due_on - 1
    WHERE user_id = (SELECT id FROM users WHERE email = '${email}')`
  const result = compose('exec', '-T', 'db', 'psql', '-U', 'e2e', '-d', 'e2e', '-v', 'ON_ERROR_STOP=1', '-c', sql)
  if (!/UPDATE [1-9]/.test(result)) throw new Error(`No reviews to move for ${email}: ${result}`)
}
