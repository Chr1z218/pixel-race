import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
await mkdir('public',{recursive:true});
let page=await readFile('index.html','utf8');
const original='r.running&&!r.done?65:350';
if(!page.includes(original))throw new Error('V80 network poll hook was not found');
// Preserve the original game and lower API traffic; interpolation remains the existing game renderer.
page=page.replace(original,'r.running&&!r.done?140:650');
await writeFile('public/index.html',page);
for (const file of ['fit-assets.js','catalog-assets.js'])await copyFile(file,'public/'+file);
