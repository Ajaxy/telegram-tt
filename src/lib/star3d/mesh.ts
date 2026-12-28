export type StarMesh = {
  positions: Float32Array<ArrayBuffer>;
  uvs: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
};

const HEADER_SIZE = 16;
const VERTEX_COUNT_OFFSET = 4;
const INDEX_COUNT_OFFSET = 8;

// Arrays are stored byte plane by byte plane, which gzip packs tighter. Vertices are numbered in order of first use, and
// each index tells how far back its vertex is, with 0 for a new one.
export function parseStarMesh(data: ArrayBuffer): StarMesh {
  const header = new DataView(data, 0, HEADER_SIZE);
  const vertexCount = header.getUint32(VERTEX_COUNT_OFFSET, true);
  const indexCount = header.getUint32(INDEX_COUNT_OFFSET, true);

  let offset = HEADER_SIZE;

  function readPlanes(count: number, valueSize: number) {
    const planes = new Uint8Array(data, offset, count * valueSize);
    const bytes = new Uint8Array(count * valueSize);
    offset += planes.length;

    for (let plane = 0; plane < valueSize; plane++) {
      for (let i = 0; i < count; i++) {
        bytes[i * valueSize + plane] = planes[plane * count + i];
      }
    }

    return bytes.buffer;
  }

  const positions = new Float32Array(readPlanes(vertexCount * 3, Float32Array.BYTES_PER_ELEMENT));
  const uvs = new Float32Array(readPlanes(vertexCount * 2, Float32Array.BYTES_PER_ELEMENT));
  const normals = new Float32Array(readPlanes(vertexCount * 3, Float32Array.BYTES_PER_ELEMENT));
  const indices = new Uint16Array(readPlanes(indexCount, Uint16Array.BYTES_PER_ELEMENT));

  let nextVertex = 0;
  for (let i = 0; i < indexCount; i++) {
    const distance = indices[i];
    indices[i] = nextVertex - distance;
    if (!distance) nextVertex++;
  }

  return { positions, uvs, normals, indices };
}
