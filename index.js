/**
 * platform-network-view — the `platform:network-view` capability: its declaration,
 * its implementation, and the suite that holds one to the other.
 *
 * ## Why this is its own repository
 *
 * The capability rule is **the kernel wires capabilities; it does not implement
 * them.** Six capabilities the runtime supplies had their declarations in one file
 * in `artifact-protocol` and their implementations spread across four files in the
 * kernel, no two sharing a boundary — so a capability was two documents in two
 * repositories with nothing holding them together, and the only thing that proved
 * either was the kernel's own suite. `platform-feed` and `platform-blobs` went
 * first; this and `platform-documentation` are the second pair, and they went
 * together because they shared `lib/native.js`, which after this move is gone
 * rather than smaller.
 *
 * The name is *derived*: the contract id with the `:` turned into a `-`. There is
 * no mapping to keep in anyone's head, and the same rule names the two repos still
 * to come.
 *
 * ## What is here and what stayed in the kernel
 *
 * Here: the declaration (`lib/declaration.js`), the implementation
 * (`lib/network-view.js`) and a conformance suite that drives the second against
 * the first. That last one is the point of the phase rather than a side effect — a
 * repository that only held moved code would have relocated a file and changed
 * nothing about who can prove what.
 *
 * Stayed, because it is the kernel's authority and not this capability's opinion
 * about itself:
 *
 *   - **the realm.** Booting a network, opening its secrets, folding its signed op
 *     log, and refusing a realm to a network whose secrets will not open, are
 *     `lib/boot.js`'s and `artifact-net`'s. A capability does not get to decide
 *     which networks a device belongs to.
 *   - **`chain.js`'s `NATIVE` table.** `@network-view` unscoped is an *isolation*
 *     statement: it says every instance on one network sees the same view, and that
 *     is a decision about what a valid graph may name.
 *   - **minting in `boot.js`.** The native is built with real authority — one realm
 *     per live network, in a process holding the device keypair.
 *
 * ## It is not an artifact
 *
 * No `manifest.json`, no `build`, no ports. It is an ordinary Bare module the
 * kernel requires directly, and it sits on the far side of the boundary an artifact
 * sees: an artifact *binds* `platform:network-view` and can never reach this
 * package.
 *
 * ## Types come through `platform-network-view/network-view` and `/declaration`
 *
 * There is no `@typedef` in this file. This is a `module.exports = <expression>`
 * file, which TypeScript reads as `export =`; a JSDoc typedef in such a file is not
 * a named type export of it, and re-declaring one here as an alias of the
 * declaration it points at collides with that declaration the moment a consumer
 * compiles both packages as one program — `TS2300: Duplicate identifier`, invisible
 * in this repo's own typecheck and reported only in the repo that sees both.
 * `artifact-net/lib/lan.js` has the full account; it cost a day there.
 *
 * So each type is declared once, in the module that owns it, and a consumer naming
 * one writes it against the subpath this package declares.
 *
 * ## The re-export is written out rather than spread
 *
 * `{ ...require('./lib/network-view') }` would be shorter and would make this file
 * stop being a document. Naming each member is how a reader learns what the front
 * door is without opening two more files, and it is what makes *adding* to the
 * surface a visible decision rather than a side effect of adding an export three
 * directories down.
 */
const declaration = require('./lib/declaration')
const implementation = require('./lib/network-view')

module.exports = {
  ID: declaration.ID,
  VERSION: declaration.VERSION,
  DECLARATION: declaration.DECLARATION,
  DECLARATIONS: declaration.DECLARATIONS,
  networkView: implementation.networkView
}
