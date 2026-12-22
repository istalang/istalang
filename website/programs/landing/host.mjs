/** The host the integration section shows: it answers what purchase.ista declares `extern`. */

// Stand-ins for a team's own services.
import process from 'node:process';

const chat = { post: (role, text) => process.stderr.write(`to ${role}: ${text}\n`) };
const payments = { charge: (id) => ({ receipt: `rcpt_${id}` }) };
const reviews = { next: async () => ({ role: 'cfo', ok: true }) };
const never = new Promise(() => undefined);

// part: host
export default {
  '/pkg/purchase.askForReview(String, /pkg/purchase.Purchase)': (role, purchase) => {
    chat.post(role, `${purchase.item}: approve?`);
    return null;
  },

  '/pkg/purchase.chargeCard(String, Int)': (id, amount) => ({
    _type: 'Ok',
    value: payments.charge(id, amount).receipt,
  }),

  // A promise: the program may wait on it for days.
  '/pkg/purchase.nextVerdict(String)': (id) => reviews.next(id),
  // end
  '/pkg/purchase.cancellation(String)': () => never,
};
