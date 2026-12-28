"""Optional external readers. Run with lib3mf, numpy, trimesh and manifold3d."""
from pathlib import Path
import io, json, sys, tempfile, zipfile
import numpy as np
import trimesh
import manifold3d as mf
import lib3mf

def check_3mf(data, report, bed=None):
    records={p['id']:p for p in report['parts'] if not bed or p['id'] in bed['items']}
    count=len(records)
    limits=report['options']
    w=lib3mf.get_wrapper()
    model=w.CreateModel()
    reader=model.QueryReader("3mf")
    reader.SetStrictModeActive(True)
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/"sample.3mf"
        path.write_bytes(data)
        reader.ReadFromFile(str(path))
        assert model.GetUnit()==lib3mf.ModelUnit.MilliMeter
        meshes=model.GetMeshObjects()
        assert meshes.Count()==count
        placements={}
        items=model.GetBuildItems()
        while items.MoveNext():
            item=items.GetCurrent()
            name=item.GetObjectResource().GetName()
            assert name in records and name not in placements
            transform=np.array([list(r) for r in item.GetObjectTransform().Fields])
            assert np.allclose(transform[:3],np.eye(3))
            placements[name]=transform[3]
            assert np.allclose(transform[3], records[name]['shift'] if bed else np.zeros(3),rtol=0,atol=.0001)
        assert len(placements)==count
        bounds=[]
        while meshes.MoveNext():
            mesh=meshes.GetCurrentMeshObject()
            assert mesh.IsValid() and mesh.IsManifoldAndOriented()
            name=mesh.GetName()
            part=records[name]
            points=np.array([list(v.Coordinates) for v in mesh.GetVertices()])
            assert np.allclose(points.min(axis=0),part['lo'],rtol=0,atol=.0001)
            assert np.allclose(points.max(axis=0),part['hi'],rtol=0,atol=.0001)
            if bed:
                assert part['material']==bed['material']
                lo,hi=points.min(axis=0)+placements[name],points.max(axis=0)+placements[name]
                gap=limits['spacing']-.0001
                assert abs(lo[2])<.0001 and hi[2]<=limits['height']+.0001
                assert min(lo[:2])>=gap and hi[0]+gap<=limits['width'] and hi[1]+gap<=limits['length']
                for a,b in bounds:
                    assert np.any((lo[:2]>=b+gap)|(hi[:2]+gap<=a))
                bounds.append((lo[:2],hi[:2]))

def audit(path):
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        report=json.loads(z.read("Assembly.json"))
        assert not report["errors"]
        check_3mf(z.read("Site.3mf"),report)
        assert sorted(p["id"] for p in report["parts"])==sorted(n for b in report["beds"] for n in b["items"])
        for bed in report["beds"]:
            check_3mf(z.read("Beds/Bed_%02d.3mf"%bed["id"]),report,bed)
        delta=0
        for part in report["parts"]:
            for ext in ("stl","obj"):
                m=trimesh.load_mesh(io.BytesIO(z.read("Parts/"+part["id"]+"."+ext)),file_type=ext,process=False)
                if ext=="stl":
                    # STL lacks indices. Join exact coordinate triples only.
                    v,ix=np.unique(m.vertices,axis=0,return_inverse=True)
                    m=trimesh.Trimesh(v,ix.reshape(-1)[m.faces],process=False)
                assert m.is_watertight and m.is_winding_consistent and m.volume>0,(path,part['id'],ext)
                assert np.all(m.area_faces>0)
                assert len(m.faces)==part["checks"]["triangles"]
                mesh=mf.Mesh(vert_properties=np.array(m.vertices,dtype=np.float32),tri_verts=np.array(m.faces,dtype=np.uint32))
                assert mf.Manifold(mesh).status()==mf.Error.NoError
                err=float(np.max(abs(m.extents-np.array(part["size"]))))
                assert err<.0005
                delta=max(delta,err)
        return dict(components=len(report["parts"]),beds=len(report["beds"]),maxDimensionErrorMm=delta,triangles=sum(p["checks"]["triangles"] for p in report["parts"]))

if __name__=="__main__":
    for p in sys.argv[1:]:
        print(Path(p).name,json.dumps(audit(p)),flush=True)
