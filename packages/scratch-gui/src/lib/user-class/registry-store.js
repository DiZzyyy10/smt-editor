// === Smalruby: This file is Smalruby-specific (where the pasted-class registry of a project is kept) ===

/**
 * The registry (registry.js) is kept on the VM runtime, because the VM's userclass extension draws the palette from it
 * and the VM package cannot import this one. It is read in four places, and all of them go through this module:
 * - the class sync (index.js) writes it whenever the class text or the project changes;
 * - the Ruby generator (ruby-generator/smt_userclass.js), from the target it is generating;
 * - the Ruby converter (ruby-to-blocks-converter/smt_userclass.js), from the converter's VM;
 * - the multitask exporter (multitask-export/scan-unifiedapi-usage.js), for the handle slots.
 * The VM extension (scratch-vm src/extensions/smt_userclass) reads the same field by name.
 */
const FIELD = 'smtUserClassRegistry';

/**
 * @param {?object} runtime - The VM runtime.
 * @returns {?object} The registry, or null before the first sync (or without a runtime).
 */
export const getRegistry = runtime => (runtime && runtime[FIELD]) || null;

/**
 * @param {object} runtime - The VM runtime.
 * @param {object} registry - The registry; replaces the previous one as a whole.
 */
export const setRegistry = (runtime, registry) => {
    runtime[FIELD] = registry;
};
