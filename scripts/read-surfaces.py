"""Independent optional DXF surface readback. Run on examples with ezdxf and Shapely 2."""
import io
import json
import sys
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import ezdxf
from shapely import LineString, MultiLineString, Polygon, union_all, difference, intersection

def surfaces(filename):
    with ZipFile(filename) as archive:
        data = json.loads(archive.read("Validation.json"))
        assert not data["errors"]
        kerfs = {r["id"]:r["kerfMm"] for r in data["physicalPlates"]}
        sheets = []
        for op in data["operations"]:
            ident = op["id"]
            name, = [k for k in archive.namelist() if k.startswith('DXF/') and k.endswith('_'+ident+'.dxf')]
            doc = ezdxf.read(io.StringIO(archive.read(name).decode(), newline=None))
            assert doc.units == 4
            counts, shape, marks = Counter(), Polygon(), []
            for e in doc.modelspace():
                points = e.get_points("xy")
                counts[e.dxf.layer] += 1
                if e.dxf.layer == 'Cut':
                    poly = Polygon(points)
                    assert e.closed and poly.is_valid
                    shape = shape.symmetric_difference(poly)
                if e.dxf.layer in ("Engrave","Score"):
                    marks.append(LineString(points))
            assert counts == Counter(op["paths"]), (name, counts, op)
            sheets.append((op, shape, marks))
        result, passes = [], []
        for op, material, marks in sheets:
            row = dict(id=op["id"], role=op["role"], bottom=op["bottom"], top=op["top"], paths=op["paths"])
            result.append(row)
            if not marks:
                continue
            assert op["role"] in ("Terrain","Foundation"),op
            eps = .0001
            upper = union_all([p.buffer(-kerfs[k["id"]]/2-eps,join_style="mitre")
                               for k,p,_ in sheets if (k["role"] in ("Terrain","Insert","Foundation")
                               and k["top"] > op["top"] + eps) or (k["role"]=="Bridge" and k["id"].endswith("_Deck"))])
            ink = MultiLineString(marks)
            row["outside_mm"] = difference(ink,material.buffer(eps)).length
            row["hidden_mm"] = intersection(ink,upper).length
            passes.extend(marks)
        duplicate = sum(p.length for p in passes) - union_all(passes).length
        return {"sheets":result, "marks":len(passes), "duplicate_mm":round(duplicate,7),
                "outside_mm":sum(s.get("outside_mm",0) for s in result),
                "hidden_mm":sum(s.get("hidden_mm",0) for s in result)}

if __name__=="__main__":
    assert len(sys.argv)>1
    for file in sys.argv[1:]:
        report=surfaces(file)
        Path(file).with_suffix(".surfaces.json").write_text(json.dumps(report,indent=2))
        print(Path(file).name,len(report.pop("sheets")),report,flush=True)
        assert max(report[k] for k in ["duplicate_mm","outside_mm","hidden_mm"])<.001
