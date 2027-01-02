import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {buildSync} from 'esbuild';
import {gzipSync} from 'fflate';
import {fileURLToPath} from 'node:url';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pkg=JSON.parse(read('package.json'));
const version=pkg.displayVersion||pkg.version;
const files=["src/js/core.js", "src/js/polygon-vendor.js", "src/js/geometry.js", "src/js/solar.js", "src/js/terrain-analysis.js", "src/js/road-geometry.js", "src/js/performance.js", "src/js/webgl-terrain.js", "src/js/terrain-renderer.js", "src/js/composition.js", "src/js/visibility.js", "src/js/renderer.js", "src/js/sections.js", "src/js/sheets.js", "src/js/master.js", "src/js/cad.js", "src/js/profiles.js", "src/js/layers.js", "src/js/components.js", "src/js/stock.js", "src/js/fabrication.js", "src/js/workshop-worker.js", "src/js/workshop.js", "src/js/suite.js", "src/js/print.js", "src/js/print-ui.js", "src/js/exports.js", "src/js/scene.js", "src/js/parsers.js", "src/js/gb-footprints.js", "src/js/data.js", "src/js/paving.js", "src/js/site-worker.js", "src/js/ui.js"];
// Embed a deterministic, compressed DWG worker so camera and map startup
// never execute the CAD codec. Keep the MIT notice with the standalone file.
const worker=buildSync({absWorkingDir:fileURLToPath(new URL('../',import.meta.url)),define:{AXO_VERSION:JSON.stringify(version)},entryPoints:['src/dwg-worker.js'],bundle:true,format:'iife',platform:'browser',target:'es2022',keepNames:true,minify:true,write:false});
const packed=Buffer.from(gzipSync(worker.outputFiles[0].contents,{mtime:0})).toString('base64');
const zip=buildSync({stdin:{contents:'export {zipSync,strToU8,gunzipSync,unzipSync} from "fflate"',resolveDir:fileURLToPath(new URL('../',import.meta.url))},bundle:true,format:'iife',globalName:'AxoZip',write:false,minify:true}).outputFiles[0].text;
const codec='/* fflate\n'+read('node_modules/fflate/LICENSE')+' */\n/*zip-start*/'+zip+'/*zip-end*//* @node-projects/acad-ts 3.10.0\n'+read('node_modules/@node-projects/acad-ts/LICENSE')+' */\nconst DWG_WORKER="'+packed+'";\n';
const clip=buildSync({entryPoints:['node_modules/clipper-lib/clipper.js'],bundle:true,platform:'browser',format:'iife',globalName:'ClipperLib',write:false,minify:true}).outputFiles[0].text;
const library='/*\n'+read('src/clipper-notice.txt').replaceAll('*/','* /')+' */\n/*clip-start*/'+clip+'/*clip-end*/\n';
// The kernel is only decoded and instantiated inside a print worker.
const kernel='/* Manifold 3.5.1 · https://github.com/elalish/manifold\n'+read('src/vendor/manifold-LICENSE.txt')+' */\nconst PRINT_LIBRARY='+JSON.stringify(['js','wasm'].map(ext=>read('src/vendor/manifold.'+ext+'.gz.b64').trim()))+';\n';
const html=read('src/template.html').replace('<!-- AXOCAD_CSS -->',()=>read('src/style.css')).replace('<!-- AXOCAD_JS -->',()=>codec+library+kernel+files.map(read).join('')).replaceAll('__AXO_VERSION__',version).replaceAll('__AXO_SUFFIX__',version.replaceAll('.','_'));
mkdirSync(new URL('../dist/',import.meta.url),{recursive:true});
writeFileSync(new URL('../dist/AxoCAD.html',import.meta.url),html);
writeFileSync(new URL('../dist/AxoCad-v'+version+'.html',import.meta.url),html);
writeFileSync(new URL('../dist/AxoCad_v'+version+'.html',import.meta.url),html);
