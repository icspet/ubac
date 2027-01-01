/** Marks a notice with no full stop of its own. ViewSheet.css adds one where notices share a
 *  paragraph, so that two of them never read as one sentence. */
export const unstopped = (said: string | undefined) =>
  said && !said.endsWith('.') ? { 'data-unstopped': '' } : {}
