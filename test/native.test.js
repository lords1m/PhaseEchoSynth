// The page for the plugin: Clair de lune must not be in it (CC BY-NC-SA, no commercial use)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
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
