import { compose } from './stack.ts'

/** Starts a fresh stack and returns the teardown that removes it. */
export default function globalSetup() {
  const remove = () => void compose('down', '--volumes')
  remove() // left over from an interrupted run
  try {
    compose('up', '--detach', '--build', '--wait', '--quiet-pull')
  } catch (error) {
    compose('logs', '--tail', '50')
    remove()
    throw error
  }
  return remove
}
