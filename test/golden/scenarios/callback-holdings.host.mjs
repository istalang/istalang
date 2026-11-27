/** The host of callback-holdings.ista: each lease is a name, and disposing one is a host call. */
let made = 0;

export default {
  '/pkg/callback-holdings.makeLease()': () => {
    made += 1;
    return `lease-${made}`;
  },
  '/pkg/callback-holdings.dispose(/pkg/callback-holdings.Lease)': () => null,
};
