/**
 * `platform:network-view` — what should I run, and who am I on this network.
 *
 * This was `ArtifactPatform/lib/native.js`'s `networkView`. What is here is the
 * capability; what stayed behind is the **realm** it is minted over, and the line
 * between them is the whole content of this file's existence, so it is stated
 * before the code:
 *
 *   - the kernel owns the realm. Booting a network, opening its secrets, folding
 *     its signed op log into a view, deciding that a network whose secrets will
 *     not open at boot gets no realm and therefore no native at all — that is
 *     `lib/boot.js` and `artifact-net`, it is authority rather than opinion, and a
 *     capability does not get to decide which networks a device belongs to.
 *   - this repo owns what a *view* is: seven questions, every answer plain JSON,
 *     every list in an order two devices compute identically, and no way to change
 *     anything.
 *
 * ## Where the kernel's knowledge stops, which is the reason this exists
 *
 * `native.js` carried this argument and it moves with the code, because it is an
 * argument about this capability and not about the kernel's file layout.
 *
 * This is the one place in the runtime that knows the words "member", "group" and
 * "permission", and it is a deliberate, minimal exception to the rule that the
 * platform knows nothing about people. The reason is bootstrap: a device cannot
 * load the users artifact to discover that it is supposed to load the users
 * artifact. So the exception is sized to that and no larger — the operations here
 * answer *what should I run* and nothing above it. What a user **is**, what a
 * group **means**, what a permission **gates**: all of that is artifacts reading
 * this view through their own contracts, and none of it is here.
 *
 * Moving the capability out of the kernel does not widen the exception and does
 * not close it. It makes it visible: there is now one repository whose whole
 * subject is the exception, next to the declaration that states it and the suite
 * that holds the implementation to it.
 *
 * ## Read-only, and that is structural rather than checked
 *
 * There is no write path here to guard. A network's state is a signed op log
 * appended by admins holding keys, no artifact holds one, and every method below
 * reads a fold of that log. The limit in the same breath: this file cannot
 * *enforce* that — `artifact-net` does, and a realm handed in with a mutable state
 * object would be a realm that was already wrong before it got here.
 *
 * ## Why the realm is a parameter and not a dependency
 *
 * `networkView` takes one. The alternative — this repo requiring the kernel — is
 * the cycle the split exists to avoid: the kernel mints the natives, so it is the
 * consumer, and a capability that reached back into it would make
 * `platform-network-view` uninstallable without the thing that installs it.
 *
 * The interface is narrow on purpose and written down as a typedef below, so "what
 * a view needs from the runtime" is a document rather than whatever the kernel
 * happened to expose. That is what makes `test/conformance.test.js` possible at
 * all: it supplies an in-memory realm and drives the real implementation, which is
 * a test about this capability instead of a test about autobase. The limit of
 * that, stated in the same breath: an in-memory realm cannot prove that a fold of
 * a real op log produces the state below, that an unsigned op is refused, or that
 * a revoked device disappears from `members()` — those are `artifact-net`'s
 * properties and its own suites are still the only things that hold them.
 *
 * ## Everything returns plain JSON, and it is not decoration
 *
 * A native instance is never handed to a realm; it is a *bind target*. An artifact
 * names a port, the router resolves it in the kernel, the host calls the method
 * here, and the answer goes back through `JSON.stringify` on its way in. So a
 * method that returned a `Set`, a `Map` or a class instance would be a method an
 * artifact could not call — which is why the sets and maps a realm's state holds
 * are spread into arrays and objects at every boundary below, and why sorting is
 * this file's job rather than a caller's.
 */
const { DECLARATION } = require('./declaration')

/**
 * A read-only window onto one network's signed state.
 *
 * Every method is a question a base artifact needs answered, and none of them
 * exposes a way to *change* anything.
 *
 * `id` is the instance name the plan minted this under, which for this capability
 * is also the network's name — `chain.js`'s `NATIVE` mints `@network-view`
 * unscoped, and `boot.js` builds one per network out of that network's realm. That
 * is why `whoami`'s error message below can name a network at all.
 *
 * @param {string} id
 * @param {Realm} realm
 * @returns {NativeInstance}
 */
function networkView (id, realm) {
  return {
    id,
    contract: DECLARATION.id,
    methods: {
      /**
       * Who this device is, as far as this network is concerned.
       *
       * `realm.assembly()` is called here and not read off boot, and that can
       * throw where the other methods cannot — assembling resolves this network's
       * secrets. It is the right behaviour twice over and was checked rather than
       * assumed. A network whose secrets would not open at boot never gets here:
       * `bootNetwork` leaves its `assembly` null and `live()` filters it out, so no
       * realm and no native exist for it. What remains is a secret that opened at
       * boot and stopped opening since — rotated, revoked, resealed to a key this
       * device no longer has — and for that the honest answer is a failure,
       * carrying `artifact-net/lib/secrets.js`'s own message, which names the
       * instance, the secret and the command an admin runs. Returning a stale
       * identity instead would be answering a question about the present with an
       * answer from the past.
       *
       * What the resolver's message cannot say is **which network**. It names the
       * instance and the secret, because those are what it has; a device in three
       * networks holds three of these views, each a separate realm, and the same
       * instance id can exist in more than one. So the network is added here, where
       * it is known, rather than plumbed down into a resolver that has no business
       * knowing about networks. The original message is kept whole and prefixed —
       * it carries the admin command, which is the part somebody has to act on.
       */
      async whoami () {
        let a
        try {
          a = await realm.assembly()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          throw new Error(`network ${id}: ${message}`, { cause: err })
        }
        return { device: realm.device, member: a.member, user: a.user ?? null }
      },

      /** Every admitted device and the user it belongs to. */
      async members () {
        const state = await realm.state()
        return [...state.devices.entries()].map(([device, user]) => ({ device, user }))
      },

      /** The groups a user belongs to, in a stable order. */
      async groupsOf (user) {
        const state = await realm.state()
        const found = []
        for (const [id, group] of state.groups) {
          if (group.members.has(user)) found.push(id)
        }
        return found.sort()
      },

      /** The users in a group, or null if no such group exists. */
      async usersOf (group) {
        const state = await realm.state()
        const found = state.groups.get(group)
        return found ? [...found.members].sort() : null
      },

      /** Every group, as plain data. */
      async groups () {
        const state = await realm.state()
        return [...state.groups.entries()]
          .map(([id, g]) => ({ id, name: g.name, members: [...g.members].sort() }))
          .sort((a, b) => a.id.localeCompare(b.id))
      },

      /** Permissions registered by artifacts on this network. */
      async permissions () {
        const state = await realm.state()
        return [...state.permissions.entries()]
          .map(([id, p]) => ({ id, artifact: p.artifact, grants: [...p.grants].sort() }))
          .sort((a, b) => a.id.localeCompare(b.id))
      },

      /** Who a permission has been granted to. Null if it was never registered. */
      async grantsOf (permission) {
        const state = await realm.state()
        const found = state.permissions.get(permission)
        return found ? [...found.grants].sort() : null
      }
    }
  }
}

/**
 * This device's standing on this network, as `assembly()` reports it.
 *
 * `user` is optional here and nullable in the declaration, and the two are not
 * the same claim: `artifact-net` omits the field for a device it has not admitted,
 * and the contract promises a caller a key that is always present. The `?? null`
 * above is where one becomes the other, and it is the only translation in this
 * file.
 *
 * @typedef {object} Assembly
 * @property {boolean} member
 * @property {string} [user]
 */

/**
 * One group as a realm's folded state holds it.
 *
 * @typedef {object} Group
 * @property {string} name
 * @property {{ has: (user: string) => boolean, [Symbol.iterator]: () => Iterator<string> }} members
 */

/**
 * One registered permission as a realm's folded state holds it.
 *
 * @typedef {object} Permission
 * @property {string} artifact
 * @property {{ [Symbol.iterator]: () => Iterator<string> }} grants
 */

/**
 * One network's folded state, at exactly the three members this capability reads.
 *
 * `devices`, `groups` and `permissions` are the whole of what a view can see, and
 * a realm's state carries more than that — the artifact set a group names, for one,
 * which the declaration says out loud is deliberately not reachable from here. So
 * the narrow typedef is not only convenience: it is the same statement the
 * declaration makes, in the form a compiler can hold this file to.
 *
 * @typedef {object} State
 * @property {Map<string, string>} devices
 * @property {Map<string, Group>} groups
 * @property {Map<string, Permission>} permissions
 */

/**
 * The runtime a view is minted over — `artifact-net`'s `Realm`, at exactly the
 * members this capability reads.
 *
 * Narrow rather than `any`, and narrow rather than importing `artifact-net`'s
 * type: this is the contract between a capability and the runtime, so it belongs
 * on the capability's side where a change to it is visible as a change to this
 * file. TypeScript is structural, so a real `Realm` satisfies it by having these
 * members and nothing has to be declared twice. It also keeps `artifact-net` out
 * of this package's manifest, which matters more than the typing does: a
 * capability that had to install the network stack to describe its own input would
 * be one whose conformance suite could not run in memory.
 *
 * @typedef {object} Realm
 * @property {string} device                    this device's key, z-base32
 * @property {() => Promise<Assembly>} assembly resolves this network's secrets, and may fail
 * @property {() => Promise<State>} state       the fold of the signed op log
 */

/**
 * What the kernel binds a `platform:*` port to.
 *
 * Declared here rather than imported from the kernel, for the reason the `Realm`
 * typedef is: the shape is what this capability produces, and this repo must not
 * require its own consumer.
 *
 * @typedef {object} NativeInstance
 * @property {string} id
 * @property {string} contract
 * @property {Record<string, (...args: any[]) => any>} methods
 */

module.exports = { networkView }
