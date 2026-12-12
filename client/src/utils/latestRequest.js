/**
 * "Only the newest request may update the screen" (#61). Without this, a slow reply for an old
 * filter, page or chat can arrive after the new one and overwrite it.
 *
 *   const isLatest = latest.next();     // at the start of a load
 *   const res = await axios.get(...);
 *   if (!isLatest()) return;            // superseded: leave state (and the spinner) alone
 *
 * latest.watch() returns the same kind of check for the load in progress, without replacing it.
 */
export function createLatest() {
    let current = 0;
    const checkFor = (ticket) => () => ticket === current;
    return {
        next: () => checkFor(++current),
        watch: () => checkFor(current),
    };
}
