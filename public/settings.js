// Preferences for this person, kept on the phone. Account details can join them here later.
import { t } from '/shared/core/i18n.js';

const KEY = 'fog.settings';
const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; }
};
export const settings = { lang: 'en', pace: 'normal', ...read() };
export const save = () => localStorage.setItem(KEY, JSON.stringify(settings));
export const tr = (key, values) => t(settings.lang, key, values);

/** Fills in the fixed wording of the page. */
export function translatePage() {
  document.documentElement.lang = settings.lang;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = tr(node.dataset.t);
  for (const node of document.querySelectorAll('[data-placeholder]')) node.placeholder = tr(node.dataset.placeholder);
  for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', tr(node.dataset.label));
}
