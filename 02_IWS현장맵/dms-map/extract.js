const fs=require('fs');
const src=fs.readFileSync(__dirname+'/../iws-3d-map/inject.js','utf8').split('\n');
const line=src.find(l=>l.startsWith('  var MAP_HTML = '));
const m=new Function(line.replace('var MAP_HTML','MAP_HTML=globalThis.__M')+';return MAP_HTML;');
fs.writeFileSync(__dirname+'/map_base.html',m());
