// node native/scripts/licenses.mjs JUCE_FOLDER WEBVIEW2_FOLDER → native/THIRD-PARTY-LICENSES.txt, from the licence files of the libraries
import fs from 'node:fs';
const [juce,wv]=process.argv.slice(2),root=new URL('../../',import.meta.url).pathname;
if(!juce||!wv)throw Error('Folders of JUCE and of the WebView2 package?');
const r=p=>fs.readFileSync(p,'utf8').replace(/\r/g,'').trim(),m=juce+'/modules/',nm=root+'node_modules/';
// licence text at the start of a source file
const head=(p,a,b)=>{const t=r(p),i=t.indexOf(a),j=t.indexOf(b,i);if(i<0||j<0)throw Error(p);return t.slice(i,j+b.length)};
const list=[
['JUCE 8.0.15','https://juce.com','AGPLv3 or the JUCE 8 End User Licence Agreement: see native/LICENSES.md. The text of the AGPLv3: https://www.gnu.org/licenses/agpl-3.0.txt',r(juce+'/LICENSE.md').split('## The JUCE Framework Dependencies')[0].trim()],
['VST3 SDK','https://github.com/steinbergmedia/vst3sdk','MIT. VST is a trademark of Steinberg Media Technologies GmbH.',r(m+'juce_audio_processors_headless/format_types/VST3_SDK/LICENSE.txt')],
['Microsoft WebView2 SDK (loader library)','https://www.nuget.org/packages/Microsoft.Web.WebView2','BSD',r(wv+'/LICENSE.txt')+'\n\n'+r(wv+'/NOTICE.txt')],
['HarfBuzz (in JUCE)','https://harfbuzz.github.io','Old MIT',r(m+'juce_graphics/fonts/harfbuzz/COPYING')],
['SheenBidi (in JUCE)','https://github.com/Tehreer/SheenBidi','Apache 2.0',r(m+'juce_graphics/unicode/sheenbidi/LICENSE')],
['libpng (in JUCE)','http://www.libpng.org','PNG Reference Library License',r(m+'juce_graphics/image_formats/pnglib/LICENSE')],
['Independent JPEG Group library (in JUCE)','https://ijg.org','IJG. This software is based in part on the work of the Independent JPEG Group.',head(m+'juce_graphics/image_formats/jpglib/README','LEGAL ISSUES\n============','assumed by the product vendor.')],
['zlib (in JUCE)','https://zlib.net','zlib',head(m+'juce_core/zip/zlib/README','Copyright notice:','madler@alumni.caltech.edu')],
['FLAC (in JUCE)','https://xiph.org/flac','BSD',r(m+'juce_audio_formats/codecs/flac/Flac Licence.txt')],
['Ogg Vorbis (in JUCE)','https://xiph.org/vorbis','BSD',r(m+'juce_audio_formats/codecs/oggvorbis/Ogg Vorbis Licence.txt')],
['LV2 (in JUCE)','https://lv2plug.in','ISC',r(m+'juce_audio_processors_headless/format_types/LV2_SDK/lv2/COPYING')],
['three.js '+JSON.parse(r(nm+'three/package.json')).version,'https://threejs.org','MIT',r(nm+'three/LICENSE')],
...[['archivo','Archivo'],['barlow-semi-condensed','Barlow Semi Condensed'],['jost','Jost'],['outfit','Outfit']].map(([i,n])=>['Font '+n,'https://fontsource.org/fonts/'+i,'SIL Open Font License 1.1',r(nm+`@fontsource/${i}/LICENSE`)]),
['Light and textures','https://polyhaven.com','CC0','studio_small_03, small_hangar_01, brown_photostudio_02, black_walnut_veneer_01, concrete_floor_worn_001, blue_metal_plate from Poly Haven'],
['Maps of planet and moon','https://www.nasa.gov','NASA media','Planet: NASA/JPL/Space Science Institute, PIA07782. Moon: NASA Scientific Visualization Studio (LROC)']];
const line='='.repeat(78);
fs.writeFileSync(root+'native/THIRD-PARTY-LICENSES.txt',`PhaseEchoSynth, VST3 plugin and program for Windows: software and data of other authors\n\n`+list.map(([n],i)=>`${i+1}. ${n}`).join('\n')+'\n\n'+list.map(([n,u,l,t],i)=>`${line}\n${i+1}. ${n}\n${u}\nLicence: ${l}\n${line}\n\n${t}\n`).join('\n'));
