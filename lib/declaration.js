/**
 * What `platform:network-view` promises, as the capability's own document.
 *
 * This was one entry in `artifact-protocol/lib/capability.js`'s `RAW` table,
 * beside five others, and the argument for moving it is not tidiness: a
 * capability whose *shape* is written in a package it does not own cannot be
 * revised, versioned or refused without a release of that package, and a
 * capability whose shape and implementation sit in two repositories is two
 * documents that can disagree silently. Here they are one repository and
 * `test/conformance.test.js` drives the second against the first on every run.
 *
 * ## The shape is parsed, not merely written
 *
 * `parseShape` is the same validator a manifest's declaration goes through, and
 * it runs at **load** — the reason `capability.js` gave for checking its own
 * table at load applies unchanged here, and applies harder to a single-entry
 * file: a shape that is quietly malformed would surface at a call boundary on a
 * device, mid-call, blaming the kernel for a fault in this file's prose.
 *
 * Rejected: exporting the raw object and letting the kernel parse it. That puts
 * the parse at the consumer, so a second consumer either repeats it or skips it,
 * and "skips it" is the one that ships.
 *
 * ## The namespace check stayed, and it is not ceremony
 *
 * `capability.js` checks every member of its table for the `platform:` prefix,
 * on the argument that an unprefixed id is one an artifact may legitimately
 * declare for itself — so this file would be a second declaration of somebody's
 * signed contract, and the shape resolvers seed the platform table *first*, so
 * this file would win and the author would have no way to see why. That argument
 * does not weaken when the table has one row; it is just that the only way to
 * break it here is to edit the literal below. The check costs a line and fails at
 * load rather than on a device.
 *
 * What it does **not** check is that this id is one the runtime actually mints.
 * That is `chain.js`'s `NATIVE` table and the kernel's `mintNatives` switch, and
 * the kernel's own suite is where the three lists are pinned to each other —
 * this repo cannot see two of them and must not pretend to.
 */
const { capability, contract } = require('artifact-protocol')

/** The contract id. The repo's name is this with the `:` turned into a `-`. */
const ID = `${capability.PLATFORM_PREFIX}network-view`

/**
 * `1.0.0`, and that is a statement rather than a placeholder.
 *
 * The whole shipped tree ports this at `^1.0.0`. A second version is a change to
 * the runtime that some devices have and some do not, so the day one appears this
 * file gains a second entry in `DECLARATIONS` rather than editing the first, and
 * the interesting work is in `chain.js` — a port whose range no supplied version
 * satisfies is a graph fault nothing currently reports.
 */
const VERSION = '1.0.0'

/**
 * The declared shape, verbatim as it was in `artifact-protocol`'s table.
 *
 * Moved rather than rewritten, deliberately. A split is judged on whether the
 * thing that moved is the thing that was there, and an "improved" description
 * arriving in the same commit as a relocation makes that unanswerable — every
 * device holding a signed release of an artifact ported at `^1.0.0` reads this
 * text through `platform:documentation`, so a reworded sentence is a change to
 * what the platform says about itself and belongs in its own commit.
 *
 * It still says "the one place the kernel knows the words member, group and
 * permission", and that sentence survived the move on purpose. The words are no
 * longer *in* the kernel — they are in `lib/network-view.js` next door — but the
 * claim the sentence makes is about the boundary, not about a directory: this is
 * the only capability through which any of them is reachable at all, and the
 * bootstrap exception it names is why it exists. Rewording it to chase the file
 * would be editing a promise to describe a layout.
 */
const SHAPE = {
  description:
    'A read-only window on the network\'s signed state. This is the one place the kernel knows the words ' +
    '"member", "group" and "permission", and the exception is bootstrap: a device cannot load the users ' +
    'artifact to discover that it is supposed to load the users artifact. So the operations here answer only ' +
    '*what should I run* — membership and an artifact set — and nothing above that line. What a user is, what ' +
    'a group means and what a permission gates are all artifacts reading this view through their own ' +
    'contracts. Nothing here can change anything: the log is appended by admins holding keys, and no ' +
    'artifact holds one.',
  operations: [
    {
      name: 'whoami',
      description: 'Who this device is, as far as this network is concerned.',
      params: [],
      returns: {
        type: 'object',
        description: 'The device\'s own standing. Not open: these three fields are the whole of what the kernel will say about the caller, and a fourth would be a decision rather than an addition.',
        fields: {
          device: { type: 'string', description: 'This device\'s public key, z-base32.' },
          member: { type: 'boolean', description: 'Whether the network has admitted this device. A bystander gets false here and empty answers everywhere else — it can read the manifest, which is public to anyone holding the network key, and it runs nothing.' },
          user: { type: 'string', nullable: true, description: 'The user this device belongs to, or null when it has not been admitted. Nullable rather than optional: the key is always present and the absence is the answer.' }
        }
      }
    },
    {
      name: 'members',
      description: 'Every admitted device and the user it belongs to.',
      params: [],
      returns: {
        type: 'array',
        description: 'One entry per admitted device, in the order the signed state holds them.',
        of: {
          type: 'object',
          description: 'One admitted device.',
          fields: {
            device: { type: 'string', description: 'The device\'s public key, z-base32.' },
            user: { type: 'string', description: 'The user it belongs to. Never null here — an entry exists because a device was admitted to a user, so the pair is the entry.' }
          }
        }
      }
    },
    {
      name: 'groupsOf',
      description: 'The groups a user belongs to, in a stable order.',
      params: [
        { name: 'user', type: 'string', description: 'The user id. A user this network has never heard of is not an error; it is in no groups.' }
      ],
      returns: {
        type: 'array',
        description: 'The group ids, sorted, so two devices computing this agree. Empty for a user in no groups, which is not distinguishable from a user who does not exist — deliberately, because the two cases have the same consequence and telling them apart would let a caller enumerate users by guessing.',
        of: { type: 'string', description: 'One group id.' }
      }
    },
    {
      name: 'usersOf',
      description: 'The users in a group, or null if no such group exists. Null and empty are different answers here, unlike groupsOf, because a group is a thing an admin created and its emptiness is a fact worth having.',
      params: [
        { name: 'group', type: 'string', description: 'The group id.' }
      ],
      returns: {
        type: 'array',
        nullable: true,
        description: 'The user ids, sorted, or null when the group was never created.',
        of: { type: 'string', description: 'One user id.' }
      }
    },
    {
      name: 'groups',
      description: 'Every group, as plain data.',
      params: [],
      returns: {
        type: 'array',
        description: 'The groups, sorted by id.',
        of: {
          type: 'object',
          description: 'One group. The artifacts a group carries are deliberately absent: that is the planner\'s input, and an artifact that could read it could read the network\'s software map out of a contract that exists to answer questions about people.',
          fields: {
            id: { type: 'string', description: 'The group id, as the admin\'s op named it.' },
            name: { type: 'string', description: 'The display name from the creating op. Not nullable: the op that creates a group carries one.' },
            members: {
              type: 'array',
              description: 'The user ids in it, sorted.',
              of: { type: 'string', description: 'One user id.' }
            }
          }
        }
      }
    },
    {
      name: 'permissions',
      description: 'Permissions registered by artifacts on this network.',
      params: [],
      returns: {
        type: 'array',
        description: 'The registered permissions, sorted by id.',
        of: {
          type: 'object',
          description: 'One permission and who holds it.',
          fields: {
            id: { type: 'string', description: 'The fully qualified permission id, artifact-scoped — send.share, not share.' },
            artifact: { type: 'string', description: 'The artifact whose manifest registered it. A permission is registered on an artifact\'s behalf when it enters a network, so this is provenance rather than ownership.' },
            grants: {
              type: 'array',
              description: 'Who it has been granted to, sorted.',
              of: { type: 'string', description: 'One grantee — a user or a group id. Which of the two is not distinguished here, and a caller that needs to know asks groups().' }
            }
          }
        }
      }
    },
    {
      name: 'grantsOf',
      description: 'Who a permission has been granted to. Null if it was never registered, which is a different answer from granted to nobody.',
      params: [
        { name: 'permission', type: 'string', description: 'The fully qualified permission id.' }
      ],
      returns: {
        type: 'array',
        nullable: true,
        description: 'The grantees, sorted, or null when nothing registered this permission.',
        of: { type: 'string', description: 'One grantee — a user or a group id.' }
      }
    }
  ]
}

if (!capability.isPlatformContract(ID)) {
  throw new Error(
    `platform-network-view: ${JSON.stringify(ID)} is outside the ${capability.PLATFORM_PREFIX} namespace; ` +
    'an id without the prefix is one an artifact may declare for itself, and the shape resolvers seed the ' +
    'platform table before they read a manifest — so this entry would silently override a signed declaration'
  )
}

/**
 * The declaration, shaped exactly like `manifest.contracts[i]` holds one, so a
 * consumer needs no translation step and cannot drift from the manifest
 * vocabulary it is standing in for.
 *
 * @type {Declaration}
 */
const DECLARATION = Object.freeze({
  id: ID,
  version: VERSION,
  shape: contract.parseShape(SHAPE, `platform declaration ${ID}.shape`)
})

/**
 * Every version of this capability this package knows, as a list.
 *
 * One entry today. The list rather than the entry because `chain.js`'s `visible`
 * feeds a substitution rule that picks a baseline out of the versions in range,
 * and `assemble.js` filters these by the port's range — a consumer that had to
 * know the count is a consumer that breaks on the day there are two.
 *
 * @type {readonly Declaration[]}
 */
const DECLARATIONS = Object.freeze([DECLARATION])

/**
 * One platform capability declaration.
 *
 * Declared here rather than aliased from `artifact-protocol`: this file is
 * `module.exports = <expression>`, which TypeScript reads as `export =`, and a
 * typedef in such a file is not a named type export of it — so re-declaring one
 * as an alias of the protocol's `Declaration` collides with that declaration in
 * whichever repository compiles both packages as one program, invisibly here.
 * `artifact-net/lib/lan.js` has the full account; it cost a day there.
 *
 * @typedef {object} Declaration
 * @property {string} id
 * @property {string} version
 * @property {import('artifact-protocol/contract').Shape} shape
 */

module.exports = { ID, VERSION, DECLARATION, DECLARATIONS }
