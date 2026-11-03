const tutorialStorageKey = 'soko-book-tutorial-completed-v1'

export function hasCompletedTutorial(): boolean {
  try {
    return window.localStorage.getItem(tutorialStorageKey) === 'yes'
  } catch {
    return false
  }
}

export function saveTutorialCompletion(): void {
  try {
    window.localStorage.setItem(tutorialStorageKey, 'yes')
  } catch {
    // Tutorial progress is optional; the Help page always lets people replay it.
  }
}
