/**
 * Removes things people paste into notes without thinking: links with
 * personal parameters, email addresses, and long numbers such as phone,
 * card, account and one-time codes. Runs in the extension before a note is
 * sent and again on the server.
 */
export function scrub(note: string): string {
  return note
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/[^\s@]+@[^\s@]+/g, '[email or UPI ID]')
    .replace(/\+?\d(?:[\s().-]?\d){3,}/g, '[number]')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim();
}
