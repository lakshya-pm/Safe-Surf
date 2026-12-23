/**
 * Placed only on pages whose address is borderline. Tells the background
 * worker when the page asks for a password or card number. It never reads
 * what anyone types.
 */
const PASSWORD = 'input[type="password"]';
const CARD = 'input[autocomplete^="cc-"], input[name*="cardnumber" i], input[name*="card_number" i], input[name="cvv" i]';

function check(): boolean {
  const password = document.querySelector(PASSWORD) !== null;
  const card = document.querySelector(CARD) !== null;
  if (!password && !card) return false;
  void chrome.runtime.sendMessage({ type: 'asks', password, card });
  return true;
}

if (!check()) {
  const observer = new MutationObserver(() => {
    if (check()) observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
  // A login box that hasn't appeared after a minute isn't worth watching for.
  setTimeout(() => observer.disconnect(), 60_000);
}
