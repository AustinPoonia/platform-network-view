/**
 * The declaration and the implementation, driven against each other.
 *
 * Before the capability split, `platform:network-view`'s shape was proved by the kernel's
 * suite or by nothing at all: `artifact-protocol` held the declaration and ran a
 * parse over it, `ArtifactPatform/lib/native.js` held the implementation, and the
 * only thing that ever compared them was `assemble.js`'s `checkedCall` — at
 * runtime, on a device, for whichever operation an artifact happened to call. An
 * operation no shipped artifact calls was never checked against its declared shape
 * anywhere, and this contract has seven of them where the kernel's suites reach
 * three.
 *
 * This suite is the answer to that, and it is why the repo exists rather than being
 * a folder with two files moved into it. It reads the *shipped* declaration — the
 * same frozen, parsed object the kernel resolves — walks every operation in it, and
 * does to each one what `checkedCall` does: validates the arguments going in and
 * the return value coming back, with `contract.validate`, against the schema the
 * declaration carries. Nothing here restates a shape.
 *
 * ## What the substrate is, and the exact edge of what that proves
 *
 * A view is minted over an `artifact-net` realm — a signed op log, folded, with
 * this network's secrets resolved. None of that is here, and an in-memory stand-in
 * is used instead. That is deliberate and it is also a limit that has to be stated
 * rather than implied:
 *
 *   - **What this proves.** That the seven operations exist, that each answers in
 *     the declared shape, that the four asymmetries the declaration is emphatic
 *     about are real — `usersOf` and `grantsOf` distinguish absent from empty while
 *     `groupsOf` deliberately does not, and `whoami` answers a non-member with
 *     `member: false` and a null user rather than refusing — that every list is
 *     sorted, that a `Set` or a `Map` never escapes as itself, and that a failure to
 *     resolve this network's secrets is reported as a failure naming the network
 *     rather than as a stale identity.
 *
 *   - **What it cannot prove.** That a fold of a real op log produces the state
 *     these methods read, that an unsigned or forged op is refused, that a revoked
 *     device really disappears from `members()`, or that a network whose secrets
 *     will not open at boot gets no realm and therefore no view at all. Those are
 *     `artifact-net`'s properties and the kernel's, and `artifact-net`'s own suites,
 *     `ArtifactPatform/test/base.test.js` and `test/secret-blast-radius.test.js`
 *     are still the only things that hold them. A suite here that stood up an
 *     autobase would be re-testing the substrate through a capability, which is how
 *     you end up with two half-proofs of one property and no owner for either.
 *
 * ## Why the fixture is asserted before anything uses it
 *
 * The first case checks the stand-in against the properties the rest of the file
 * relies on. A conformance suite driving a fixture that quietly stopped holding
 * groups would pass everything and mean nothing, and this file has no network and
 * no timing to blame for a silence — so the fixture is the one thing that gets
 * checked twice.
 */
const t = require('bare-tap')
const assert = require('bare-assert')

const { contract } = require('artifact-protocol')
const { DECLARATION, ID, VERSION, networkView } = require('..')

/** @type {[string, () => Promise<void> | void][]} */
const cases = []
const test = (/** @type {string} */ n, /** @type {any} */ f) => cases.push([n, f])

/**
 * Narrow a thrown value, loudly.
 *
 * Duck-typed rather than `instanceof Error`, matching every other suite in this
 * tree: a value thrown across a realm boundary carries that realm's
 * `Error.prototype` and fails the host's check while being an error in every sense
 * a test cares about. Nothing here crosses a realm, and copying the strict version
 * would be a difference between suites with no argument behind it.
 *
 * @param {unknown} err
 * @returns {asserts err is Error}
 */
function threw (err) {
  const shape = /** @type {{ message?: unknown } | null | undefined} */ (err)
  assert.ok(typeof shape?.message === 'string', `threw something with no message: ${String(err)}`)
}

/** One declared operation, by name, failing loudly rather than returning undefined. */
function operation (/** @type {string} */ name) {
  const op = DECLARATION.shape.operations.find((o) => o.name === name)
  // Not `?.` and not a default. A renamed operation means every case below is
  // exercising a shape of this file's invention, which is the whole failure mode
  // the "read the shipped declaration" argument is about.
  assert.ok(op !== undefined,
    `${ID} no longer declares ${name}; it declares ` +
    DECLARATION.shape.operations.map((o) => o.name).join(', '))
  return op
}

/**
 * Do to one call exactly what `assemble.js`'s `checkedCall` does to it.
 *
 * Arguments through the declared parameter schemas, the answer through the declared
 * return schema, both with `contract.validate`, which throws on a fault. That is
 * the point of driving it this way rather than writing `assert.equal` on each shape
 * by hand: the kernel's check and this one are the *same function over the same
 * document*, so a declaration this implementation cannot satisfy fails here rather
 * than on somebody's device mid-call.
 *
 * The declared params are walked rather than the supplied args, so a call that
 * forgot a required argument is a fault and not a silent skip. `optional` is the
 * declaration's way of saying an absence is legal, and `validate` reads it.
 *
 * @param {any} instance @param {string} name @param {any[]} args
 */
async function checked (instance, name, args) {
  const op = operation(name)

  op.params.forEach((param, i) => {
    if (args[i] === undefined && param.optional === true) return
    contract.validate(args[i], param, `${ID}.${name}(${param.name})`)
  })

  const method = instance.methods[name]
  assert.equal(typeof method, 'function', `${name} is not a function on the built instance`)

  const answer = await method(...args)
  if (op.returns !== undefined) contract.validate(answer, op.returns, `${ID}.${name}() return value`)
  return answer
}

/* ───────────────────────────── the substrate ────────────────────────────── */

/**
 * An in-memory stand-in for an `artifact-net` realm, at exactly the three members
 * `lib/network-view.js` declares it needs and not one more.
 *
 * State is held the way a real fold holds it — `Map`s of `Set`s — rather than as
 * the arrays the operations answer with. That is what makes the "nothing escapes as
 * a Set" cases reachable at all: a fixture that stored arrays would have the
 * implementation's spreads doing nothing observable, and every case asserting the
 * conversion would be theatre.
 *
 * The insertion order is deliberately *unsorted* — `zoe` before `amy`, `ops` before
 * `admins` — because sortedness is a declared promise on five of the seven
 * operations and a fixture built in sorted order proves it accidentally or not at
 * all.
 *
 * @param {object} [opts]
 * @param {string} [opts.device]
 * @param {Assembly | (() => never)} [opts.assembly]  what `assembly()` resolves to, or a thrower
 */
function realm (opts = {}) {
  const device = opts.device ?? 'device-a'

  /** @type {Map<string, string>} */
  const devices = new Map([
    ['device-c', 'zoe'],
    ['device-a', 'amy'],
    ['device-b', 'amy']
  ])

  /** @type {Map<string, { name: string, members: Set<string> }>} */
  const groups = new Map([
    ['ops', { name: 'Operations', members: new Set(['zoe', 'amy']) }],
    ['admins', { name: 'Admins', members: new Set(['zoe']) }],
    ['empty', { name: 'Nobody Yet', members: new Set() }]
  ])

  /** @type {Map<string, { artifact: string, grants: Set<string> }>} */
  const permissions = new Map([
    ['send.share', { artifact: 'send', grants: new Set(['zoe', 'ops']) }],
    ['notes.read', { artifact: 'notes', grants: new Set() }]
  ])

  const assembly = opts.assembly ?? { member: true, user: 'amy' }

  return {
    device,
    async assembly () {
      if (typeof assembly === 'function') return assembly()
      return assembly
    },
    async state () { return { devices, groups, permissions } },

    // Not part of the interface `lib/network-view.js` declares. The cases that need
    // to change the network's state reach for these, so that they cannot do it by
    // calling an operation and accidentally testing that a read-only contract has a
    // write path.
    raw: { devices, groups, permissions }
  }
}

/**
 * This device's standing, as the fixture reports it.
 *
 * @typedef {object} Assembly
 * @property {boolean} member
 * @property {string} [user]
 */

/* ─────────────────────── the fixture, checked first ─────────────────────── */

test('the in-memory realm behaves the way every case below assumes', async () => {
  const r = realm()
  const state = await r.state()

  assert.equal(state.devices.size, 3, 'three admitted devices, two of them one user\'s')
  assert.equal(state.devices.get('device-a'), 'amy')
  assert.equal(state.groups.size, 3, 'three groups, one of them deliberately empty')
  assert.equal(state.groups.get('empty')?.members.size, 0)
  assert.equal(state.permissions.size, 2)

  // The property every sortedness case below depends on: the fixture is not already
  // in the order the operations promise.
  assert.equal([...state.groups.keys()].join(','), 'ops,admins,empty',
    'the fixture is pre-sorted, so nothing below proves sorting')
  assert.equal([...state.devices.values()].join(','), 'zoe,amy,amy')

  // And the collections really are collections, or the "nothing escapes as a Set"
  // cases are asserting against arrays that were arrays all along.
  assert.ok(state.groups.get('ops')?.members instanceof Set)
  assert.ok(state.permissions.get('send.share')?.grants instanceof Set)

  assert.equal((await r.assembly()).user, 'amy')
})

/* ───────────────────── the surface is the declared one ──────────────────── */

test('the built instance is exactly the declared surface, no more and no less', () => {
  const built = networkView('@network-view', realm())

  // `conforms` is `artifact-protocol`'s own answer to "is there an operation here by
  // this name, bound to something callable", and it is the function the kernel uses
  // on an artifact's instance. Using it rather than a hand-rolled loop means this
  // case cannot pass a rule the kernel would fail.
  assert.equal(contract.conforms(built.methods, DECLARATION.shape).join('; '), '',
    'the implementation is missing an operation its declaration promises')

  // And the other direction, which `conforms` does not answer and which matters
  // here for a reason it does not for an artifact: an *undeclared* method on a
  // native is reachable from an artifact — `assemble.js` resolves the operation list
  // from the declaration to decide what to validate, so a method with no declared
  // shape is a method whose arguments and return value nothing checks. For the one
  // capability that can see every member of a network, that is an unchecked path
  // into the signed state.
  const declared = DECLARATION.shape.operations.map((o) => o.name).sort()
  const present = Object.keys(built.methods).sort()
  assert.equal(present.join(','), declared.join(','),
    `the instance offers ${present.join(',')} and declares ${declared.join(',')}`)
})

test('the instance answers on the contract it declares, at the version it declares', () => {
  const built = networkView('@network-view', realm())

  // `targetChecks` looks the declaration up by *the contract the native says it
  // answers on*, not by the port's. A native whose `contract` string drifted from
  // its declaration would resolve no shape and go silently unchecked, which is the
  // exact hole the platform declarations were introduced to close.
  assert.equal(built.contract, ID)
  assert.equal(built.id, '@network-view', 'the plan\'s target name is carried through')
  assert.equal(DECLARATION.version, VERSION)
  assert.equal(ID, 'platform:network-view', 'the id the repo is named after')
})

/* ──────────────── every operation, driven through its shape ─────────────── */

test('every declared operation is driven and every answer validates against its schema', async () => {
  const built = networkView('@network-view', realm())

  const who = await checked(built, 'whoami', [])
  assert.equal(who.device, 'device-a')
  assert.equal(who.member, true)
  assert.equal(who.user, 'amy')

  assert.equal((await checked(built, 'members', [])).length, 3)
  assert.equal((await checked(built, 'groupsOf', ['amy'])).join(','), 'ops')
  assert.equal((await checked(built, 'usersOf', ['ops'])).join(','), 'amy,zoe')
  assert.equal((await checked(built, 'groups', [])).length, 3)
  assert.equal((await checked(built, 'permissions', [])).length, 2)
  assert.equal((await checked(built, 'grantsOf', ['send.share'])).join(','), 'ops,zoe')

  // Coverage of this file over its own subject, asserted rather than eyeballed: the
  // seven calls above are the seven declared operations. An eighth added to the
  // declaration fails here instead of being quietly undriven, which is the failure
  // mode of a conformance suite written as a list of cases.
  assert.equal(DECLARATION.shape.operations.length, 7,
    'an operation was added or removed; drive it above rather than editing this number')
})

/* ─────────── absent and empty, which the declaration argues about ───────── */

test('usersOf and grantsOf distinguish absent from empty, because an admin created one', async () => {
  const built = networkView('@network-view', realm())

  // The declaration is explicit that this asymmetry is a decision: a group is a
  // thing an admin created and its emptiness is a fact worth having, so null and []
  // are different answers. Both branches are driven through the declared schema,
  // which is what makes `nullable: true` on an array a checked claim rather than a
  // note.
  assert.strictEqual(await checked(built, 'usersOf', ['no-such-group']), null)
  assert.equal((await checked(built, 'usersOf', ['empty'])).length, 0, 'created and empty is not absent')

  assert.strictEqual(await checked(built, 'grantsOf', ['no-such-permission']), null)
  assert.equal((await checked(built, 'grantsOf', ['notes.read'])).length, 0,
    'registered and granted to nobody is not unregistered')
})

test('groupsOf refuses that distinction, so a caller cannot enumerate users by guessing', async () => {
  const built = networkView('@network-view', realm())

  // The other half of the asymmetry, and the security argument behind it stated as
  // behaviour: a user this network never heard of has to be indistinguishable from a
  // user in no groups, or the contract is a membership oracle. So both answer `[]`
  // and neither answers null — and `groupsOf`'s declared return is *not* nullable,
  // so a future implementation returning null for the unknown user fails the shape
  // check here rather than leaking on a device.
  const unknown = await checked(built, 'groupsOf', ['nobody-at-all'])
  assert.equal(JSON.stringify(unknown), '[]')

  const state = await realm().state()
  state.groups.get('ops')?.members.delete('amy')
  const orphan = await checked(networkView('@network-view', realm()), 'groupsOf', ['zoe'])
  assert.equal(orphan.join(','), 'admins,ops', 'a user in groups still lists them')

  // `false` and not `undefined`: `parseShape` normalises the flag onto every schema
  // it returns, so the absence in the source literal is a decision the parser records
  // rather than a field a reader has to infer. Asserting the parsed value is asserting
  // what the kernel will read.
  assert.strictEqual(operation('groupsOf').returns?.nullable, false,
    'groupsOf declared a nullable return, which is the oracle this case refuses')
  assert.strictEqual(operation('usersOf').returns?.nullable, true,
    'usersOf stopped being nullable, so absent and empty have collapsed into one answer')
})

test('a bystander gets an answer rather than a refusal, and it is empty everywhere', async () => {
  // The declaration says a device the network has not admitted gets `false` here and
  // empty answers everywhere else — it can read the manifest, which is public to
  // anyone holding the network key, and it runs nothing. So the honest shape of that
  // is a *successful* call, which is what makes it worth a case: the obvious
  // implementation of "not a member" is a throw, and a throw would be a different
  // contract.
  const bystander = networkView('@network-view', {
    device: 'device-x',
    async assembly () { return { member: false } },
    async state () { return { devices: new Map(), groups: new Map(), permissions: new Map() } }
  })

  const who = await checked(bystander, 'whoami', [])
  assert.equal(who.member, false)
  assert.strictEqual(who.user, null, 'null rather than absent — the key is always there')

  assert.equal((await checked(bystander, 'members', [])).length, 0)
  assert.equal((await checked(bystander, 'groups', [])).length, 0)
  assert.equal((await checked(bystander, 'permissions', [])).length, 0)
})

/* ───────────────────── order, which two devices must agree on ───────────── */

test('every list the declaration calls sorted is sorted, from an unsorted fold', async () => {
  const built = networkView('@network-view', realm())

  // Five of the seven operations promise an order, and the promise is not
  // cosmetic: two devices reading the same signed log have to compute the same
  // answer, or an artifact that hashes or compares one is comparing a coincidence.
  // The fixture holds everything in insertion order, so each of these is a real
  // check rather than a pass-through.
  assert.equal((await checked(built, 'groupsOf', ['zoe'])).join(','), 'admins,ops')
  assert.equal((await checked(built, 'usersOf', ['ops'])).join(','), 'amy,zoe')
  assert.equal((await checked(built, 'groups', [])).map((/** @type {any} */ g) => g.id).join(','), 'admins,empty,ops')
  assert.equal((await checked(built, 'groups', []))[2].members.join(','), 'amy,zoe', 'and each group\'s members too')
  assert.equal((await checked(built, 'permissions', [])).map((/** @type {any} */ p) => p.id).join(','), 'notes.read,send.share')
  assert.equal((await checked(built, 'grantsOf', ['send.share'])).join(','), 'ops,zoe')
})

test('members keeps the order the signed state holds them in, and says so', async () => {
  // The one list that is deliberately *not* sorted, which is why it is asserted
  // separately: the declaration says "in the order the signed state holds them",
  // and a well-meaning `.sort()` added here would be a silent change to a promise
  // rather than an improvement. Two devices agree on this order because the fold
  // does, not because this file does.
  const built = networkView('@network-view', realm())
  const members = await checked(built, 'members', [])

  assert.equal(members.map((/** @type {any} */ m) => m.device).join(','), 'device-c,device-a,device-b')
  assert.ok(/order the signed state holds them/.test(String(operation('members').returns?.description)),
    'the declaration stopped promising the fold\'s order; this case is asserting a stale promise')
})

/* ─────────── nothing crosses the boundary that a realm cannot read ──────── */

test('no Set and no Map escapes, because an artifact would not be able to read one', async () => {
  // A native's answer goes back into a realm through `JSON.stringify`, so a method
  // handing back a `Set` would hand back `{}` and a `Map` would hand back `{}` too —
  // an artifact reading `members.length` would get `undefined` and nothing would
  // have failed. `contract.validate` catches it because the declared type is
  // `array`, which is the point of driving these through the schema; this case
  // states the underlying reason so a future `type: 'any'` cannot quietly reopen it.
  const built = networkView('@network-view', realm())

  const groups = await checked(built, 'groups', [])
  for (const group of groups) {
    assert.ok(Array.isArray(group.members), `group ${group.id} handed back a ${group.members?.constructor?.name}`)
  }
  const permissions = await checked(built, 'permissions', [])
  for (const p of permissions) assert.ok(Array.isArray(p.grants))

  // The strongest form of it: every node of the whole answer, not just the two
  // fields named above.
  //
  // What stood here called itself the strongest form and was the weakest — a
  // `JSON.parse(JSON.stringify(x))` compared back against `JSON.stringify(x)`.
  // That comparison could not have detected the `Set` in this case's own title.
  // The first `stringify` had already turned it into `{}`, so both sides of the
  // `==` described the same flattened copy and agreed about the loss; the only
  // difference it was ever able to report was integer-like keys reordering. So
  // the answer is walked instead, and the walk looks at what a value *is* before
  // anything has had a chance to flatten it.
  assertPlainJson({ groups, permissions }, 'the answer')
})

/**
 * Assert that `v` is JSON at every node, by inspecting the value rather than by
 * round-tripping it.
 *
 * `Object.getPrototypeOf(v) === Object.prototype` is the load-bearing line: it is
 * what refuses a `Set`, a `Map`, a `Date` and an `Error`, each of which
 * `JSON.stringify` writes as `{}` or as a string without complaint. The
 * primitive arms cover the rest of what the door drops — `undefined` and a
 * function vanish, `NaN` and an infinity become `null`.
 *
 * Written here rather than imported. This repo depends on `artifact-protocol` and
 * on nothing else in the tree, and a shared test helper would be a new edge
 * between packages that are deliberately unaware of each other — the same twenty
 * lines also stand in `platform-feed` and in the three surface adapters. A
 * duplicated walk costs a future edit in six places; a shared one costs the
 * independence, and the independence is the property.
 *
 * @param {unknown} v @param {string} at
 */
function assertPlainJson (v, at) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return
  if (typeof v === 'number') {
    assert.ok(Number.isFinite(v), `${at} is ${String(v)}, which JSON writes as null`)
    return
  }
  assert.equal(typeof v, 'object', `${at} is a ${typeof v}, which no realm would receive`)
  const o = /** @type {any} */ (v)
  if (Array.isArray(o)) {
    o.forEach((x, i) => {
      assert.ok(x !== undefined, `${at}[${i}] is undefined, which JSON writes as null`)
      assertPlainJson(x, `${at}[${i}]`)
    })
    return
  }
  assert.equal(Object.getPrototypeOf(o), Object.prototype,
    `${at} is a ${o.constructor?.name ?? 'null-prototype object'}, which crosses as {}`)
  for (const k of Object.keys(o)) {
    assert.ok(o[k] !== undefined, `${at}.${k} is undefined, so JSON would drop the key entirely`)
    assertPlainJson(o[k], `${at}.${k}`)
  }
}

test('the view is a read-only window: mutating what it answered changes no state', async () => {
  // There is no write path to test, so what is testable is that the answers are
  // *copies*. A caller handed the fold's own `Set` could add a member to a group by
  // editing a reply, which would be a write path arrived at by accident — and one no
  // declaration would describe, because nothing in the contract says it exists.
  const r = realm()
  const built = networkView('@network-view', r)

  const groups = await checked(built, 'groups', [])
  groups[0].members.push('intruder')
  groups.length = 0

  const again = await checked(built, 'groups', [])
  assert.equal(again.length, 3, 'the second read is not the first read\'s array')
  assert.equal(again.find((/** @type {any} */ g) => g.id === 'admins').members.join(','), 'zoe',
    'a caller edited the network\'s state through a returned array')
  assert.equal(r.raw.groups.get('admins')?.members.has('intruder'), false)
})

/* ─────────── whoami is the one operation that is allowed to fail ────────── */

test('a secret that stopped opening is a failure naming the network, not a stale identity', async () => {
  // `assembly()` resolves this network's secrets and is the only call here that can
  // fail. The declaration promises a device's *present* standing, so answering from
  // a cached past would be answering a question about now with an answer from then.
  // What this case pins is the part that is this file's own work rather than the
  // resolver's: the resolver's message names the instance and the secret because
  // that is what it has, and the network is added here, where it is known.
  const built = networkView('acme-ops', realm({
    assembly: () => { throw new Error('secret `admin-key` for instance `ops` is sealed to a key this device does not have; run `artifact network reseal`') }
  }))

  let caught = null
  try { await built.methods.whoami() } catch (err) { caught = err }
  assert.notEqual(caught, null, 'whoami swallowed a failure to resolve this network\'s secrets')
  threw(caught)

  assert.ok(/^network acme-ops: /.test(caught.message), caught.message)
  assert.ok(/artifact network reseal/.test(caught.message),
    'the resolver\'s message was rewritten rather than prefixed, and it carries the admin command')
  assert.ok(caught.cause !== undefined, 'the original is not reachable from the one thrown')
})

test('the other six answer with no secrets at all, which is what makes whoami the exception', async () => {
  // Stated as a case rather than left implicit, because "one operation can throw" is
  // only interesting next to "the others cannot". A fixture whose `assembly()` always
  // throws still answers every other question, since a fold of a signed log needs no
  // secret — so a future implementation that started resolving secrets somewhere else
  // fails here rather than turning six read-only questions into six that can fail on
  // a rotated key.
  const built = networkView('acme-ops', realm({
    assembly: () => { throw new Error('no secret for you') }
  }))

  assert.equal((await checked(built, 'members', [])).length, 3)
  assert.equal((await checked(built, 'groups', [])).length, 3)
  assert.equal((await checked(built, 'permissions', [])).length, 2)
  assert.equal((await checked(built, 'groupsOf', ['amy'])).join(','), 'ops')
  assert.equal((await checked(built, 'usersOf', ['admins'])).join(','), 'zoe')
  assert.equal((await checked(built, 'grantsOf', ['send.share'])).join(','), 'ops,zoe')
})

/* ─────────── the exception is sized to bootstrap and no larger ──────────── */

test('a view answers what to run and nothing above that line', async () => {
  // The declaration's own argument, asserted rather than left as prose. The words
  // "member", "group" and "permission" are reachable here and nowhere else in the
  // runtime, and the reason is bootstrap — a device cannot load the users artifact
  // to discover that it should load the users artifact. What keeps that an exception
  // rather than a hole is that a group's *artifacts* are not on the answer: that is
  // the planner's input, and a caller who could read it could read the network's
  // software map out of a contract about people.
  const built = networkView('@network-view', realm())

  const groups = await checked(built, 'groups', [])
  for (const group of groups) {
    assert.equal(Object.keys(group).sort().join(','), 'id,members,name',
      `group ${group.id} carries a fourth field; the declaration closes this object at three`)
  }

  const who = await checked(built, 'whoami', [])
  assert.equal(Object.keys(who).sort().join(','), 'device,member,user',
    'whoami grew a field, and the declaration says a fourth would be a decision rather than an addition')
})

/* ─────────────────── the declaration is the shipped one ─────────────────── */

test('the shipped declaration is parsed, frozen, and in the platform namespace', () => {
  // The case that would notice this file testing a shape of its own invention, and
  // the case that would notice the declaration having stopped going through
  // `artifact-protocol`'s parser — which is what makes it the same kind of object a
  // manifest's declaration is, rather than an object literal that looks like one.
  assert.equal(ID.startsWith('platform:'), true)
  assert.equal(Object.isFrozen(DECLARATION), true, 'a consumer could edit the platform\'s promise')

  // `parseShape` normalises and refuses; re-parsing what it produced has to be a
  // fixed point, and if it throws then what the kernel resolves is not what this
  // package validated at load.
  const reparsed = contract.parseShape(DECLARATION.shape, `${ID}.shape`)
  assert.equal(JSON.stringify(reparsed), JSON.stringify(DECLARATION.shape),
    'the parsed shape is not stable under its own parser')

  // Every operation carries the two things `checkedCall` needs, or an operation is
  // declared and unenforceable — the state four contracts in this tree were in
  // before the platform declarations existed.
  for (const op of DECLARATION.shape.operations) {
    assert.ok(typeof op.description === 'string' && op.description.length > 0, `${op.name} has no description`)
    assert.ok(Array.isArray(op.params), `${op.name} has no params list`)
    assert.ok(op.returns !== undefined, `${op.name} declares no return value, so nothing checks what it answers`)
  }
})

/* ─────────────────────────────── run them ───────────────────────────────── */

async function main () {
  t.plan(cases.length)
  for (const [name, fn] of cases) {
    try { await fn(); t.pass(name) } catch (err) { t.fail(`${name} — ${err instanceof Error ? err.message : err}`) }
  }
}

main()
