from pathlib import Path
import ezdxf,json,xml.etree.ElementTree as X,subprocess,re,math,gc,itertools
from ezdxf import bbox
import sys
# Optional, independent desktop check. Run against generated samples and
# the separate directory containing the unzipped fabrication archive.
root,fab=map(Path,sys.argv[1:3])
out={}
plans={}
for file in sorted(itertools.chain(root.glob('*.dxf'),fab.rglob('*.dxf')),key=lambda f:f.stat().st_size):
    doc=ezdxf.readfile(file)
    ms=doc.modelspace()
    audit=doc.audit()
    row=dict(entities=len(ms),unit=doc.units,errors=len(audit.errors),fixes=len(audit.fixes))
    if file.name.startswith('Nairn_Plan'):
        plans[doc.units]=[(e.dxf.layer,[(x,y) for x,y in e.get_points('xy')]) for e in ms]
    if 'Model' not in file.name:
        box=bbox.extents(ms)
        row['size']=[v for v in box.size]
        row['openCuts']=sum(1 for e in ms if e.dxf.layer=='Cut' and not e.closed)
        assert not row['openCuts']
        if file.name.startswith('Calibration'):
            assert row['size']==[10000,20000,0] and row['unit']==4
    assert not row['errors'] and not row['fixes'],row
    out[str(file.relative_to(root if root in file.parents else fab))]=row
    print(file,row,flush=True)
    del ms,audit,doc
    gc.collect()
assert len(plans[4])==len(plans[6])
d=0
for (ka,a),(kb,b) in zip(plans[6],plans[4]):
    assert ka==kb and len(a)==len(b)
    for (x,y),(u,v) in zip(a,b):d=max(d,abs(x*1000-u),abs(y*1000-v))
assert d<0.000501
out['maxMmVsM_delta_mm']=d
for f in root.glob('*.dwg'):
    lines=subprocess.check_output(['ogrinfo','-al','-so',str(f)],text=True)
    n=sum(map(int,re.findall('Feature Count: (\\d+)',lines)))
    if f.name.startswith('Calibration'):
        assert n==1 and '(0.000000, -20000.000000) - (10000.000000, 0.000000)' in lines
        out[f.name]=dict(entities=n,dimensions_mm=[10000,20000])
        continue
    assert n==2962,(n,f)
    obj=subprocess.check_output(['ogr2ogr','-f','GeoJSON','/vsistdout/',str(f),'C-ROAD'])
    lines3=[e['geometry']['coordinates'] for e in json.loads(obj)['features']]
    rings=[r for k,r in plans[4 if '_mm' in str(f) else 6] if k=='C-ROAD']
    remaining=lines3[:]
    for q in rings:
        if len(q)>1800:continue
        j=next(i for i,v in enumerate(remaining) if len(v)==len(q) and all(math.dist(a[:2],b)<1e-5 for a,b in zip(v,q)))
        del remaining[j]
    q=max(rings,key=len)
    chain=remaining[0]+[p for r in remaining[1:] for p in r[1:]]
    assert len(chain)==len(q)+1
    assert all(math.dist(v[:2],p)<1e-5 for v,p in zip(chain,q+[q[0]]))
    print('Read all road vertices from',f,flush=True)
    out[f.name]=dict(entities=n,unit=re.search(r'INSUNITS=(\d+)',lines)[1],extents=re.findall(r'EXTM(?:IN|AX)=([^\n]+)',lines)[:2])
for f in (fab/'SVG').glob('*.svg'):
    svg=X.parse(f).getroot()
    assert svg.attrib['width']=='544mm' and svg.attrib['height']=='544mm'
    out[f.name]=[svg.attrib['width'],svg.attrib['height']]
X.parse(root/'Nairn_Site.dae')
out['DAE_XML']='parsed'
out['Reader']='ezdxf '+ezdxf.__version__+' for DXF. GDAL CAD for DWG. SVG and DAE XML parsed.'
(root/'Independent_Readback.json').write_text(json.dumps(out,indent=2))
print('Max error',d)
