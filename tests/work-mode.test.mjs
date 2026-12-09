import assert from 'node:assert/strict';
import {test} from 'node:test';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {mkdtempSync, rmSync} from 'node:fs';
import {WorkMode} from '../work-mode.mjs';
import {targetTeam} from '../work-pmr.mjs';

const teams = [{id:12,name:'春潮'},{id:9,name:'云杉'}];
test('project routing requires a single existing team supported by the source or heading',() => {
  const route = (teamId,source,heading='工作随记') => targetTeam({teamId,source},teams,heading);
  assert.equal(route(12,'我来调试','春潮'),12);
  assert.equal(route(12,'春潮的任务'),12);
  assert.equal(route(12,'普通事项'),0);
  assert.equal(route(24,'春潮的任务'),0);
  assert.equal(route(12,'春潮与云杉'),0);
  assert.equal(route(0,'和春潮无关'),0);
});

function fixture(t,model) {
  const dir = mkdtempSync(path.join(tmpdir(),'writer-flow-'));
  const rows=[],notes=[],writes=[];
  const opts = {file:path.join(dir,'work.db'), idle:0, model, pmr:async (args,payload) => {
    if (args[0] === 'teams') return teams;
    if (args[0] === 'list') return rows;
    if (args[1] === 'history') return notes;
    if (args[1] === 'show') return rows[0];
    writes.push(payload);
    if (args[0] === 'new') {
      const item = {id:rows.length+1,...payload};
      rows.push(item);
      return item;
    }
    notes.push({id:notes.length+1,body:JSON.stringify({message:payload.message}),kind:'follow_up',created_at:new Date().toISOString()});
    return {};
  }};
  let work = new WorkMode(opts);
  t.after(() => {work.db.close();rmSync(dir,{recursive:true,force:true});});
  return {work,rows,notes,writes,reopen:() => {work.db.close();work = new WorkMode(opts);return work;}};
}
const action = (source,extra={}) => ({kind:'new',title:'复核导出',message:source,source,teamId:0,...extra});

test('ignores disabled drafts, survives restart, preserves routing, deduplicates external progress',async t => {
  const old = '过去的文字', body = '春潮要复核导出';
  const f = fixture(t,async ({passages}) => {
    assert.deepEqual(passages,[body]);return [action(body,{teamId:12})];
  });
  let w = f.work;
  w.capture('r',null,'a.md','',old);
  assert.equal(w.status().pending,0);
  w.toggle(true);w.capture('r','a.md','b.md',old,old+'\n'+body);
  w = f.reopen();await w.tick();await w.tick();
  assert.equal(w.history()[0].teamName,'春潮');
  assert.equal(f.writes[0].team_id,12);
  assert.equal(w.status(0).notices.length,1);
  f.notes.push({id:1,kind:'change',body:JSON.stringify({status:{from:'待处理',to:'已完成'}}),created_at:new Date().toISOString()});
  await w.pollHistory();
  w.run('UPDATE watches SET due=0');
  await w.pollHistory();
  assert.equal(w.history().length,2);
  assert.match(w.history()[0].message,/已完成/);
  assert.equal(w.status(1).notices.length,1);
});

test('a lost create receipt is reconciled across restart without resending',async t => {
  const f=fixture(t,async () => [action('我来处理')]);
  const w=f.work;
  w.toggle(true);w.capture('r',null,'a.md','','我来处理');
  await w.tick();
  const successful=w.pmr;
  w.pmr=async (...args) => {await successful(...args);throw Error('connection lost');};
  await w.tick();
  assert.equal(w.history()[0].state,'sending');
  const restored=f.reopen();await restored.tick();
  assert.equal(restored.history()[0].state,'done');
  assert.equal(f.writes.length,1);
  assert.equal(f.writes[0].team_id,0);
});

test('discard stale AI replies after an edit or disabling work mode',async t => {
  let resolve,started;
  const ready = new Promise(r=>{started=r;});
  const {work}=fixture(t,async () => {started();return new Promise(r=>{resolve=r;});});
  work.toggle(true);work.capture('r',null,'a.md','','我来处理');
  const pending=work.tick();await ready;
  work.toggle(false);work.toggle(true);resolve([action('我来处理')]);await pending;
  assert.deepEqual(work.history(),[]);
  assert.equal(work.status().pending,0);
});

test('ambiguous follow-up remains local until confirmed as personal',async t => {
  const {work,writes}=fixture(t,async () => [action('我来处理',{kind:'follow',caseId:999})]);
  work.toggle(true);work.capture('r',null,'a.md','','我来处理');await work.tick();await work.tick();
  const row=work.history()[0];assert.equal(row.state,'review');assert.equal(writes.length,0);
  work.decide(row.seq,'personal');await work.tick();
  assert.equal(writes.length,1);assert.equal(writes[0].team_id,0);
});

test('links results by passage number, keeps valid siblings and finishes a malformed batch once',async t => {
  const source='我会在周五核对导出列。';
  const {work,writes}=fixture(t,async () => [
    {kind:'new',passageId:2,title:'核对导出列',source:'我将在周五检查导出的列。'},
    {kind:'new',passageId:99,title:'来源不明'},
    null
  ]);
  work.toggle(true);work.capture('r',null,'a.md','','手记\n'+source);
  await work.tick();await work.tick();await work.tick();
  assert.equal(work.status().pending,0);
  assert.equal(work.status().error,undefined);
  assert.equal(writes.length,1);assert.ok(writes[0].description.startsWith(source+'\n'));
  const records=work.history();
  assert.equal(records.length,2);
  assert.equal(records.find(r=>r.state==='done').source,source);
  const review=records.find(r=>r.state==='review');
  assert.equal(review.kind,'unlinked');
  assert.throws(()=>work.decide(review.seq,'personal'));
  work.decide(review.seq,'dismiss');
  assert.equal(work.status().review,0);
});
