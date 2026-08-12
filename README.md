# platform-network-view

The `platform:network-view` capability: what it promises, how it reads one
network's signed state, and the suite that drives the second against the first.

A view is **what should I run, and who am I here** — the seven questions a base
artifact has to have answered before any artifact that knows what a *user* is can
be loaded at all. It is the only place in the runtime where the words "member",
"group" and "permission" are reachable, and that is a sized exception rather than
a layer: a device cannot load the users artifact to discover that it is supposed
to load the users artifact.

```js
const { DECLARATION, networkView } = require('platform-network-view')

const view = networkView('@network-view', realm)   // the kernel does this, not you
await view.methods.whoami()                        // { device, member, user }
await view.methods.groupsOf('amy')                 // ['ops'] — sorted, so two devices agree
```

## Why this is a repository

`ROADMAP.md` Phase 6a, and the rule
`ArtifactPatform/scripts/all-repos.sh --check-doors` enforces: **the kernel wires
capabilities; it does not implement them.** Six capabilities the runtime supplies
had their declarations in one file in `artifact-protocol` and their
implementations spread over four files in the kernel, no two sharing a boundary.
So a capability was two documents in two repositories with nothing holding them
together, and the only thing proving either was the kernel's own suite — which
means an operation no shipped artifact happened to call was checked against its
declared shape nowhere at all. This contract has seven operations and the
kernel's suites reach three of them.

[`platform-feed`](https://github.com/AustinPoonia/platform-feed) and
[`platform-blobs`](https://github.com/AustinPoonia/platform-blobs) were the first
two out. This and
[`platform-documentation`](https://github.com/AustinPoonia/platform-documentation)
are the second pair, and they went together because they shared
`ArtifactPatform/lib/native.js` — which after this move does not exist, rather
than being shorter. The name is *derived* — the contract id with the `:` turned
into a `-` — so there is no mapping to remember, and the same rule names
`platform-store` and `platform-host` when they follow.

## What is here, and what is deliberately not

Here:

- **`lib/declaration.js`** — the declared shape, parsed at load through
  `artifact-protocol`'s own `parseShape`, which is the same validator a manifest's
  declaration goes through. Moved verbatim rather than reworded: every device
  holding a signed release reads this text through `platform:documentation`, so a
  changed sentence is a change to what the platform says about itself and belongs
  in its own commit.
- **`lib/network-view.js`** — seven read-only questions, every answer plain JSON,
  every list in an order two devices compute identically.
- **`test/conformance.test.js`** — every declared operation driven, arguments and
  return values run through `contract.validate` against the declaration itself.
  This is the point of the phase rather than a side effect: a repository that only
  held moved code would have relocated a file and changed nothing about who can
  prove what.

Not here, because it is the kernel's authority and not this capability's opinion
about itself:

- **the realm.** Booting a network, opening its secrets, folding its signed op log
  into the state these methods read, and refusing a realm to a network whose
  secrets will not open at boot, are `ArtifactPatform/lib/boot.js`'s and
  `artifact-net`'s. A capability does not get to decide which networks a device
  belongs to.
- **`chain.js`'s `NATIVE` table.** `@network-view` is minted *unscoped*, which is
  an isolation statement: every instance on one network sees the same view, and
  two networks on one device hold two views that cannot reach each other. Letting
  the thing being scoped write its own scope is the same mistake as letting a
  contained process name its own containment.
- **minting in `boot.js`.** One native per live network, built in a process
  holding the device keypair.

The realm is therefore a **parameter**, not a dependency. `networkView` takes one
and `lib/network-view.js` writes down the three members it reads as a typedef —
so "what a view needs from the runtime" is a document rather than whatever the
kernel happened to expose. Requiring the kernel would be the cycle the split
exists to remove: the kernel is the consumer.

## What a view is not

**It is not a user system, and the exception is sized to bootstrap.** The
operations answer *what should I run* — membership and an artifact set — and
nothing above that line. What a user **is**, what a group **means**, what a
permission **gates** are all artifacts reading this view through their own
contracts. A group's *artifacts* are deliberately absent from `groups()`: that is
the planner's input, and a caller who could read it could read the network's
software map out of a contract that exists to answer questions about people.

**It is not writable, and that is structural rather than checked.** A network's
state is a signed op log appended by admins holding keys, and no artifact holds
one. What this repo can prove is the weaker, still-worth-proving half: every
answer is a copy, so a caller cannot add a member to a group by editing a reply.

**Absent and empty are different answers in two places and deliberately the same
in a third.** `usersOf` and `grantsOf` return `null` for a thing nobody created,
because a group is a thing an admin made and its emptiness is a fact worth
having. `groupsOf` refuses that distinction: a user this network never heard of
has to be indistinguishable from a user in no groups, or the contract is a
membership oracle a caller can enumerate by guessing.

**`whoami` is the one operation that can fail.** It resolves this network's
secrets, so a secret that opened at boot and has since been rotated, revoked or
resealed produces a failure carrying `artifact-net/lib/secrets.js`'s own message —
which names the instance, the secret and the command an admin runs — prefixed with
the network, which is the one thing that resolver cannot know. Returning a stale
identity would be answering a question about the present with an answer from the
past.

## The conformance suite, and the exact edge of what it proves

It reads the shipped, parsed, frozen declaration, walks every operation, and does
to each what `assemble.js`'s `checkedCall` does — arguments in and answer out
through `contract.validate`. Nothing in it restates a shape, so an implementation
that drifts from the declaration fails here rather than on a device mid-call.

The realm it drives over is in-memory, and the limit is worth stating rather than
implying. **It proves** that the seven operations exist and answer in the declared
shape, that the sorted lists are sorted from an unsorted fold and `members` is
deliberately not, that `null` and `[]` mean different things where the
declaration says they do and the same thing where it says they must, that a
bystander gets empty answers rather than a refusal, that no `Set` or `Map` escapes
to a realm that could not read one, and that a failure to resolve a secret names
the network. **It cannot prove** that a fold of a real op log produces this state,
that a forged op is refused, that a revoked device disappears from `members()`, or
that a network whose secrets will not open gets no view at all — those are
`artifact-net`'s properties and the kernel's, and `artifact-net`'s own suites,
`ArtifactPatform/test/base.test.js` and `test/secret-blast-radius.test.js` are
still the only things that hold them. A suite here that stood up an autobase would
be re-testing the substrate through a capability, which is how you get two
half-proofs of one property and no owner for either.

## Development

```
npm test          # the conformance suite, under the Bare runtime
npm run typecheck
```

Plain JS with JSDoc types, checked by `tsc --checkJs --strict` over the suite as
well as the source. It is not an artifact: no `manifest.json`, no `build`, no
ports. Nothing here is installable or testable on its own — it is one of the
twenty-six repos `ArtifactPatform/scripts/all-repos.sh` runs as a set, because
`artifact-protocol` arrives through `file:../artifact-protocol`.
