import { parseEq } from './lib/eq-file.js';
import { saveEq } from './lib/extension.js';

const CLOSE_DELAY_MS = 1500;
const fileInput = document.getElementById('file-input');
const message = document.getElementById('message');

function showMessage(text, { error = false } = {}) {
  message.textContent = text;
  message.classList.toggle('error', error);
}

fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  if (!file) return;
  const { eq, skipped } = parseEq(await file.text());
  if (eq.filters.length === 0 && skipped > 0) {
    showMessage(`No filters found (${skipped} unrecognised lines)`, { error: true });
    return;
  }
  try {
    await saveEq(eq);
  } catch (error) {
    showMessage(error.message, { error: true });
    return;
  }
  showMessage(`Imported ${eq.filters.length} filters, skipped ${skipped} lines`);
  setTimeout(() => window.close(), CLOSE_DELAY_MS);
});
