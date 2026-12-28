/**
 * Whether your builds of Leaf, LeafDesk, Leaf Installer and Leaf Runtime update themselves, and from where. Change these before you build.
 * The apps read it as they're built, so keep each on its own line, written just like this.
 */

/** Building your own? Make this false, or a newer release from Leaf may be offered over yours. */
export const LEAF_UPDATES = true;

/**
 * Empty: Leaf's releases. To update from your own, the address of the folder that has leaf.json, leafdesk.json leaf-installer.json and leaf-runtime.json,
 * such as https://github.com/you/leaf/releases/latest/download
 * The computer apps only take what's signed with the key in their tauri.conf.json, so put yours there too.
 */
export const LEAF_UPDATE_URL = '';
