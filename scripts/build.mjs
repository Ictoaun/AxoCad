import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const files=["src/js/core.js", "src/js/solar.js", "src/js/terrain-analysis.js", "src/js/road-geometry.js", "src/js/performance.js", "src/js/webgl-terrain.js", "src/js/terrain-renderer.js", "src/js/renderer.js", "src/js/sections.js", "src/js/exports.js", "src/js/scene.js", "src/js/parsers.js", "src/js/data.js", "src/js/site-worker.js", "src/js/ui.js"];
const html=read('src/template.html').replace('<!-- AXOCAD_CSS -->',()=>read('src/style.css')).replace('<!-- AXOCAD_JS -->',()=>files.map(read).join(''));
mkdirSync(new URL('../dist/',import.meta.url),{recursive:true});
writeFileSync(new URL('../dist/AxoCAD.html',import.meta.url),html);
