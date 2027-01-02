// The page for the plugin: Clair de lune must not be in it (CC BY-NC-SA, no commercial use)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pacer} from '../src/native.js';
test('The page of the plugin does not contain Clair de lune',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pes-'));
  try{
    execFileSync(process.execPath,['build.mjs','--native',dir],{cwd:new URL('..',import.meta.url),stdio:'pipe'});
    const all=fs.readdirSync(dir).map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('');
    const has=f=>all.includes(fs.readFileSync(new URL('../midi/'+f,import.meta.url)).toString('base64').slice(200,1200));
    assert.ok(has('greensleeves.mid'),'another melody is there, as a check of the test');
    assert.ok(!has('debussy-clair-de-lune.mid'));
    assert.ok(!/clair de lune|maestro/i.test(all));
  }finally{fs.rmSync(dir,{recursive:true})}
});

// ms: time of one picture. Result: times of the pictures
const film=(p,from,to,ms,view=()=>'a')=>{const o=[];for(let t=from;t<to;t+=16){if(!p.due(t,view(t)))continue;p.drawn(t);o.push(t);t+=Math.max(0,ms(t)-16)}return o};
test('The scene waits only when many pictures are slow',()=>{
  const fast=film(pacer(),0,3000,()=>10);assert.ok(fast.length>180);
  // one stop: the window was minimised or the host opened a file. The picture goes on at once
  const stop=film(pacer(),0,6000,t=>t>=1000&&t<1016?2000:10);assert.ok(stop.filter(t=>t>3000&&t<3300).length>15);
  // no graphics card: most of the time is free for the controls
  const slow=film(pacer(),0,60000,()=>500);assert.ok(slow.length<35&&slow.length>20,slow.length+' pictures');
  const p=pacer();film(p,0,1000,()=>10);p.pause();assert.ok(film(p,61000,61200,()=>10).length>10,'after a minimised window');
});
test('A new size of a slow scene gets its picture at once',()=>{
  const at=20000,o=film(pacer(),0,30000,()=>500,t=>t<at?'a':'b');const first=o.find(t=>t>=at);assert.ok(first-at<=516,'after '+(first-at)+' ms');
});
