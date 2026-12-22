"""Optional independent audit of generated example archives. Requires ezdxf and Shapely."""
import io, sys, zipfile, json, csv
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
import ezdxf
from shapely import Polygon, symmetric_difference, union_all

def read_archive(file):
    stats=Counter()
    with zipfile.ZipFile(file) as z:
        assert z.testzip() is None
        cert=json.loads(z.read('Validation.json'))
        assert not cert['errors']
        profiles={}
        for name in z.namelist():
            if name.endswith('.svg'):
                root=ET.fromstring(z.read(name))
                if not name.startswith('Reference/'):
                    assert root.get('width').endswith('mm')
                stats['svg']+=1
            if not name.endswith('.dxf'):
                continue
            doc=ezdxf.read(io.StringIO(z.read(name).decode(),newline=None))
            audit=doc.audit()
            assert not audit.errors and not audit.fixes and doc.units==4, name
            stats['dxf']+=1
            rings=[]
            for entity in doc.modelspace():
                assert entity.dxftype()=='LWPOLYLINE'
                stats['entities']+=1
                if entity.dxf.layer!='Cut':
                    continue
                poly=Polygon(entity.get_points('xy'))
                if not entity.closed or not poly.is_valid or poly.is_empty:
                    print(name,'invalid ring',poly.area,flush=True)
                    stats['invalid']+=1
                stats['cut_profiles']+=1
                rings.append(poly)
            if name.startswith(('DXF/','Tiles/')) and not stats['invalid']:
                geometry=Polygon()
                for ring in rings:
                    geometry=symmetric_difference(geometry,ring)
                profiles[Path(name).stem.removeprefix(file.stem+'_')]=geometry
        if stats['invalid']:
            return dict(stats)
        # Independent symmetric difference of the stock-free tile reconstruction.
        if not cert["settings"]["kerf"] and not cert["settings"]["jointGap"]:
            for parent,shape in profiles.items():
                tiles=[g for k,g in profiles.items() if k.startswith(parent+'_R') and k[-3]=='C']
                if not tiles:
                    continue
                diff=shape.symmetric_difference(union_all(tiles)).area
                assert diff<.001,(parent,diff)
                assert abs(sum(t.area for t in tiles)-shape.area)<.001
                stats['tile_assemblies']+=1
                stats['max_tile_difference_mm2']=max(stats['max_tile_difference_mm2'],diff)
        stats["material_rows"]=len(list(csv.reader(io.StringIO(z.read('Materials.csv').decode()))))-1
        stats["pdf"]=int(any(n.endswith('.pdf') and z.read(n).startswith(b'%PDF-') for n in z.namelist()))
        print(file.name,dict(stats),flush=True)
    return dict(stats)

if __name__=='__main__':
    base=Path(sys.argv[1])
    reports={f.name:read_archive(f) for f in sorted(base.glob('*.zip'))}
    (base/'Independent_DXF.json').write_text(json.dumps(reports,indent=2))
    assert reports and not any(v.get('invalid') for v in reports.values())
