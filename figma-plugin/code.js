// Runs in Figma's plugin sandbox. Reads the JSON produced by Sorti's
// "Export JSON" button (see src/lib/color/figmaExport.ts) and
// creates/updates real Figma Variables from it - re-running an import is
// safe: existing collections/variables are matched by name and updated in
// place rather than duplicated.

figma.showUI(__html__, { width: 420, height: 560 });

function hexToRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const bigint = parseInt(full, 16);
  return {
    r: ((bigint >> 16) & 255) / 255,
    g: ((bigint >> 8) & 255) / 255,
    b: (bigint & 255) / 255,
  };
}

async function findCollectionByName(name) {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  return collections.find((c) => c.name === name) || null;
}

/** Creates the collection if missing, and makes sure every requested mode name exists on it. Returns modeId lookups by name. */
async function ensureCollection(def) {
  let collection = await findCollectionByName(def.name);

  if (!collection) {
    collection = figma.variables.createVariableCollection(def.name);
    const defaultModeId = collection.modes[0].modeId;
    collection.renameMode(defaultModeId, def.modes[0]);
  }

  const modeIdByName = {};
  collection.modes.forEach((m) => {
    modeIdByName[m.name] = m.modeId;
  });

  def.modes.forEach((modeName) => {
    if (!modeIdByName[modeName]) {
      modeIdByName[modeName] = collection.addMode(modeName);
    }
  });

  return { collection, modeIdByName };
}

/** Finds an existing variable in `collection` with the exact path name, so re-imports update rather than duplicate. */
async function findVariableInCollection(collection, name) {
  const ids = collection.variableIds;
  for (const id of ids) {
    const v = await figma.variables.getVariableByIdAsync(id);
    if (v && v.name === name) return v;
  }
  return null;
}

async function importVariables(payload) {
  let created = 0;
  let updated = 0;

  for (const collectionDef of payload.collections) {
    const { collection, modeIdByName } = await ensureCollection(collectionDef);

    for (const varDef of collectionDef.variables) {
      let variable = await findVariableInCollection(collection, varDef.name);
      if (!variable) {
        variable = figma.variables.createVariable(varDef.name, collection, varDef.type || 'COLOR');
        created += 1;
      } else {
        updated += 1;
      }

      if (varDef.description) variable.description = varDef.description;

      for (const [modeName, hex] of Object.entries(varDef.valuesByMode)) {
        const modeId = modeIdByName[modeName];
        if (!modeId) continue;
        variable.setValueForMode(modeId, hexToRgb(hex));
      }
    }
  }

  return { created, updated };
}

figma.ui.onmessage = async (msg) => {
  if (msg.type !== 'import') return;

  try {
    const result = await importVariables(msg.payload);
    figma.ui.postMessage({ type: 'done', created: result.created, updated: result.updated });
    figma.notify(`Created ${result.created}, updated ${result.updated} variable(s)`);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    figma.ui.postMessage({ type: 'error', message });
    figma.notify(`Import failed: ${message}`, { error: true });
  }
};
