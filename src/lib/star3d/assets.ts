import type { StarAssets } from './renderer';

import { preloadImage } from '../../util/files';
import { parseStarMesh } from './mesh';

import flecksUrl from '../../assets/models/star3d/flecks.png';
import meshUrl from '../../assets/models/star3d/star.bin?url&no-inline';

let loadedAssets: StarAssets | undefined;

export async function loadStarAssets() {
  if (!loadedAssets) {
    try {
      const [mesh, flecks] = await Promise.all([fetchMesh(), preloadImage(flecksUrl)]);
      loadedAssets = { mesh, flecks };
    } catch (err) {
      return undefined;
    }
  }

  return loadedAssets;
}

async function fetchMesh() {
  const response = await fetch(meshUrl);

  return parseStarMesh(await response.arrayBuffer());
}
