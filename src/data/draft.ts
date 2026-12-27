// Rezept aus "#/rezept?…" merken, bis die Rezeptseite es abholt (überlebt den Login).
import { parseRecipeLink, type RecipeDraft } from '../lib/recipeLink'

const KEY = 'kochkorb-rezept'
const EVENT = 'kochkorb-rezept'

function capture() {
  const draft = parseRecipeLink(location.hash)
  if (!draft) return false
  try { localStorage.setItem(KEY, JSON.stringify(draft)) } catch { return false }
  history.replaceState(null, '', location.pathname + location.search)
  return true
}

export function captureRecipeFromUrl() {
  capture()
  window.addEventListener('hashchange', () => { if (capture()) window.dispatchEvent(new Event(EVENT)) })
}

export function onRecipeLink(run: () => void) {
  window.addEventListener(EVENT, run)
  return () => window.removeEventListener(EVENT, run)
}

export function hasPendingRecipe() {
  try { return localStorage.getItem(KEY) !== null } catch { return false }
}

export function takePendingRecipe(): RecipeDraft | null {
  try {
    const raw = localStorage.getItem(KEY)
    localStorage.removeItem(KEY)
    return raw ? (JSON.parse(raw) as RecipeDraft) : null
  } catch { return null }
}
