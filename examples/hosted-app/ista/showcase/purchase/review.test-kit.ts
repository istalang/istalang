/**
 * Where the review screen's inputs sit in its drawing (review.ista `reviewView`, reason.ista), one
 * home for the tests that drive it: a change to the form's layout moves them here alone.
 */

/** The decision form, inside the "Your decision" section's card. */
const FORM = '/children/4/children/0/children/0';
export const OUTCOME = `${FORM}/children/0/value`;
export const COMMENT = `${FORM}/children/2/value`;
export const DECIDE = `${FORM}/actions/0/children/1/press`;
/** The reason modal's field and its button. */
export const REASON = '/children/0/value';
export const REJECT = '/actions/0/press';
