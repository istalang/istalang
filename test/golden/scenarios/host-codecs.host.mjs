/** The host of host-codecs.ista: greets a name, keeps what is sent, and describes its leases. */
export default {
  '/pkg/host-codecs.greet(/pkg/host-codecs.Name)': (name) => `hello ${String(name)}`,
  '/pkg/codec-queue.send(T)': () => null,
  '/pkg/host-codecs.openAll()': () => [{ id: 'a' }, { id: 'b' }],
  '/pkg/host-codecs.find()': () => ({ id: 'c' }),
  '/pkg/host-codecs.describeAll(/std/prelude.Array</pkg/host-codecs.Lease>, /std/prelude.Optional</pkg/host-codecs.Lease>)':
    (leases, found) => JSON.stringify([leases, found]),
  '/pkg/host-codecs.release(/pkg/host-codecs.Lease)': () => null,
};
