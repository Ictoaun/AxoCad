"""Optional Nairn DAE comparison and Assimp readback. Requires libassimp 5."""
import ctypes as c
import json
import math
import os
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

assimp = c.CDLL("libassimp.so.5")
assimp.aiImportFile.argtypes = [c.c_char_p, c.c_uint]
assimp.aiImportFile.restype = c.c_void_p
assimp.aiReleaseImport.argtypes = [c.c_void_p]
assimp.aiReleaseImport.restype = None


def measure(path):
    # Ask Assimp to validate the imported scene and triangulate.
    scene = assimp.aiImportFile(os.fsencode(path), 0x408)
    if not scene:
        raise ValueError(f"Could not import {path.name}")
    assimp.aiReleaseImport(scene)
    result = dict(file=path.name, bytes=path.stat().st_size, assimp=True)
    if path.suffix != '.dae':
        return result
    groups = {}
    thin = wrong = count = 0
    for geom in ET.parse(path).findall('.//{*}geometry'):
        name = geom.get('name')
        if name in ('Buildings', 'Terrain_Base'):
            continue
        coords = list(map(float, geom.find('.//{*}float_array').text.split()))
        points = list(zip(coords[::3], coords[1::3]))
        area = 0
        for plist in geom.findall('.//{*}polylist'):
            inputs = plist.findall('{*}input')
            stride = max(int(i.get('offset')) for i in inputs) + 1
            offset = next(int(i.get('offset')) for i in inputs if i.get('semantic') == 'VERTEX')
            indices = iter(map(int, plist.find('{*}p').text.split()[offset::stride]))
            for size in map(int, plist.find('{*}vcount').text.split()):
                ring = [points[next(indices)] for _ in range(size)]
                edges = list(zip(ring, ring[1:] + ring[:1]))
                a = sum(x*v-y*u for (x, y), (u, v) in edges) / 2
                wrong += a <= 0
                thin += abs(a) < .001 * max(math.dist(x, y)**2 for x, y in edges)
                count += 1
                area += abs(a)
            assert next(indices, None) is None
        groups[name] = groups.get(name, 0) + area
    total = sum(groups.values())
    assert count and math.isfinite(total)
    return dict(result, faces=count, thin=thin, nonpositive=wrong, topAreaM2=total,
                excessM2=total - 1360**2, groups=groups)


if __name__ == '__main__':
    print(json.dumps([measure(Path(f)) for f in sys.argv[1:]], indent=2))
