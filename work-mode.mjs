import {DatabaseSync} from 'node:sqlite';
import {createHash, randomUUID} from 'node:crypto';
import {chmodSync} from 'node:fs';
import {caseNumber, targetTeam} from './work-pmr.mjs';

// Advance one bounded window of an edit at a time. The unchanged suffix stays
// attached to the intermediate baseline, so a long paste survives restarts.
function changeWindow(before, after) {
  let start = 0, end = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  while (end < before.length - start && end < after.length - start &&
    before[before.length - end - 1] === after[after.length - end - 1]) end++;
  const tail = after.length - end;
  let stop = Math.min(start + 6000, tail);
  if (stop < tail) {
    const boundary = after.lastIndexOf('\n', stop - 1);
    if (boundary > start) stop = boundary + 1;
  }
  const left = Math.max(after.lastIndexOf('\n', Math.max(0, start - 1)) + 1, start - 400);
  const rightBreak = after.indexOf('\n', stop);
  const right = Math.min(rightBreak < 0 ? after.length : rightBreak, stop + 400);
  const passages = after.slice(Math.min(left,start),right).split('\n').map(s => s.trim()).filter(Boolean);
  const existing = new Set(before.split('\n').map(s => s.trim()));
  return {passages: start === tail ? [] : passages.filter(s => !existing.has(s)), before: before.slice(Math.min(left,start),Math.min(before.length - end + 400,start + 6000)),
    next: after.slice(0,stop) + after.slice(tail)};
}

const fingerprint = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
export class WorkMode {
  constructor({file, pmr, model, idle = 12000}) {
    this.db = new DatabaseSync(file);
    chmodSync(file, 0o600);
    this.pmr = pmr;
    this.model = model;
    this.idle = idle;
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS settings(enabled INTEGER NOT NULL);
      INSERT INTO settings SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM settings);
      CREATE TABLE IF NOT EXISTS sheets(id TEXT PRIMARY KEY, folder TEXT, file TEXT, base TEXT, draft TEXT, due INTEGER, error TEXT DEFAULT '', UNIQUE(folder,file));
      CREATE TABLE IF NOT EXISTS entries(seq INTEGER PRIMARY KEY, token TEXT UNIQUE, sheet TEXT, file TEXT, kind TEXT, source TEXT, title TEXT, message TEXT, team INTEGER, teamName TEXT, caseId INTEGER, state TEXT, detail TEXT DEFAULT '', created INTEGER, finished INTEGER);
      CREATE TABLE IF NOT EXISTS watches(caseId INTEGER PRIMARY KEY,entry INTEGER,since INTEGER,due INTEGER,error TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS receipts(id INTEGER PRIMARY KEY,entry INTEGER);
      CREATE TRIGGER IF NOT EXISTS receipt_after_update AFTER UPDATE OF state ON entries
        WHEN NEW.state IN ('done','review','uncertain','failed') AND NEW.state <> OLD.state
        BEGIN INSERT INTO receipts(entry) VALUES(NEW.seq); END;
      CREATE TRIGGER IF NOT EXISTS receipt_after_insert AFTER INSERT ON entries
        WHEN NEW.state IN ('done','review')
        BEGIN INSERT INTO receipts(entry) VALUES(NEW.seq); END;
    `);
    this.enabled = !!this.one('SELECT enabled FROM settings').enabled;
    this.generation = 0;
  }
  one(sql,...args) { return this.db.prepare(sql).get(...args); }
  all(sql,...args) { return this.db.prepare(sql).all(...args); }
  run(sql,...args) { return this.db.prepare(sql).run(...args); }
  atomic(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { fn(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  toggle(enabled) {
    if (this.enabled === enabled) return;
    this.atomic(() => {
      this.run('UPDATE settings SET enabled=?', Number(enabled));
      if (!enabled) {
        this.run("UPDATE sheets SET base='',draft='',due=NULL,error=''");
        this.run("UPDATE entries SET state='skipped',detail='关闭工作模式时取消' WHERE state='ready'");
      }
    });
    this.enabled = enabled;
    this.generation++;
  }
  capture(folder, oldFile, file, before, after) {
    const sheet = oldFile && this.one('SELECT * FROM sheets WHERE folder=? AND file=?',folder,oldFile);
    if (!file) {
      if (sheet) this.run("UPDATE sheets SET file=NULL,base='',draft='',due=NULL,error='' WHERE id=?",sheet.id);
      return;
    }
    if (!this.enabled || before === after) {
      if (sheet && file !== oldFile) this.run('UPDATE sheets SET file=? WHERE id=?',file,sheet.id);
      return;
    }
    const due = Date.now() + this.idle;
    if (sheet) {
      this.run("UPDATE sheets SET file=?,base=?,draft=?,due=?,error='' WHERE id=?",file,sheet.due == null ? before : sheet.base,after,due,sheet.id);
    } else this.run('INSERT INTO sheets(id,folder,file,base,draft,due) VALUES(?,?,?,?,?,?)',randomUUID(),folder,file,before,after,due);
  }
  forget(folder,file) {
    this.run("UPDATE sheets SET file=NULL,base='',draft='',due=NULL,error='' WHERE folder=? AND file=?",folder,file);
  }
  status(after = -1) {
    return {enabled:this.enabled, busy:!!this.busy,
      pending:this.one('SELECT COUNT(*) AS n FROM sheets WHERE due IS NOT NULL').n,
      error:this.one("SELECT error FROM sheets WHERE error<>'' ORDER BY due LIMIT 1")?.error,
      cursor:this.one('SELECT COALESCE(MAX(id),0) AS id FROM receipts').id,
      notices:after >= 0 ? this.all('SELECT r.id,e.kind,e.state,e.title,e.teamName,e.caseId,e.message FROM receipts r JOIN entries e ON e.seq=r.entry WHERE r.id>? ORDER BY r.id DESC LIMIT 4',after) : [],
      syncError:this.one("SELECT error FROM watches WHERE error<>'' ORDER BY due LIMIT 1")?.error,
      review:this.one("SELECT COUNT(*) AS n FROM entries WHERE state IN ('review','uncertain','failed')").n};
  }
  history(before) {
    return this.all('SELECT seq,file,kind,source,title,message,teamName,caseId,state,detail,created,finished FROM entries WHERE seq<? ORDER BY seq DESC LIMIT 50', before || Number.MAX_SAFE_INTEGER);
  }
  decide(seq,action) {
    const row = this.one('SELECT * FROM entries WHERE seq=?',seq);
    if (!row) throw Error('整理记录不存在');
    if (action === 'dismiss' && ['review','uncertain','failed'].includes(row.state))
      this.run("UPDATE entries SET state='skipped',detail='已收起' WHERE seq=?",seq);
    else if (action === 'personal' && row.state === 'review' && row.kind !== 'unlinked' && this.enabled)
      this.run("UPDATE entries SET kind='new',team=0,teamName='个人',caseId=0,state='ready',detail='' WHERE seq=?",seq);
    else if (action === 'retry' && row.state === 'failed' && this.enabled)
      this.run("UPDATE entries SET state='ready',detail='' WHERE seq=?",seq);
    else if (action === 'check'  && row.state === 'uncertain' && this.enabled)
      this.run("UPDATE entries SET state='sending' WHERE seq=?",seq);
    else throw Error('这条记录当前无法执行此操作');
  }
  async tick() {
    if (!this.enabled || this.busy) return;
    this.busy = true;
    try {
      const entry = this.one("SELECT * FROM entries WHERE state IN ('sending','ready') ORDER BY seq LIMIT 1");
      if (entry) {
        if (entry.state === 'sending') await this.reconcile(entry);
        else await this.send(entry);
        return;
      }
      const sheet = this.one('SELECT * FROM sheets WHERE due<=? ORDER BY due LIMIT 1',Date.now());
      if (sheet) {
        try { await this.extract(sheet); }
        catch (e) { this.run('UPDATE sheets SET due=?,error=? WHERE id=? AND due=?',Date.now()+60000,e.message,sheet.id,sheet.due); }
      }
    } finally { this.busy = false; }
  }
  async extract(sheet) {
    const generation = this.generation;
    const edit = changeWindow(sheet.base,sheet.draft);
    let actions = [], teams = [], cases = [];
    const heading = sheet.draft.split('\n',1)[0].slice(0,150);
    if (edit.passages.length) {
      [teams,cases] = await Promise.all([this.pmr(['teams']),this.pmr(['list','--queue','open'])]);
      const prior = this.all("SELECT title,source,message,caseId FROM entries WHERE sheet=? AND state='done' ORDER BY seq DESC LIMIT 30",sheet.id);
      actions = await this.model({heading,passages:edit.passages,before:edit.before,prior,
        teams:teams.map(({id,name}) => ({id,name})),
        cases:cases.map(({id,title,team_id}) => ({id,title,teamId:team_id || 0}))});
    }
    if (this.generation !== generation || this.one('SELECT due FROM sheets WHERE id=?',sheet.id)?.due !== sheet.due ||
      this.one('SELECT draft FROM sheets WHERE id=?',sheet.id)?.draft !== sheet.draft) return;
    this.atomic(() => {
      let unlinked = false;
      for (const candidate of actions) {
        const passageId = candidate?.passageId;
        const quote = typeof candidate?.source === 'string' ? candidate.source.trim() : '';
        const passage = Number.isSafeInteger(passageId) ? edit.passages[passageId-1] : undefined;
        // The model selects a passage. Only text retrieved from the manuscript is used as evidence.
        const source = passage || (passageId == null && quote && edit.passages.some(p => p.includes(quote)) ? quote : '');
        if (!source || !['new','follow','review'].includes(candidate?.kind) ||
          typeof candidate.title !== 'string' || !candidate.title.trim()) {
          unlinked = true;
          continue;
        }
        const a = {...candidate,source};

        if (sheet.base.includes(a.source.trim())) continue;
        const team = targetTeam(a,teams,heading);
        let kind = a.kind, caseId = 0;
        const item = cases.find(c => c.id === a.caseId);
        if (kind === 'follow') {
          if (item && ((item.team_id || 0) === team || a.source.toUpperCase().match(/\bPMR-\d+\b/g)?.includes(caseNumber(item.id)))) caseId = item.id;
          else kind = 'review';
        }
        if (kind === 'new' && cases.some(c => (c.team_id || 0) === team && c.title.trim() === a.title.trim())) kind = 'review';
        const teamId = caseId ? item.team_id || 0 : team;
        const name = teamId ? teams.find(t => t.id === teamId)?.name || item?.team_name || '项目组' : '个人';
        const token = fingerprint(sheet.id,a.source.trim(),a.title.trim());
        this.run(`INSERT OR IGNORE INTO entries(token,sheet,file,kind,source,title,message,team,teamName,caseId,state,created)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,token,sheet.id,sheet.file,kind,a.source.trim(),a.title.slice(0,200),source,
          teamId,name,caseId,kind === 'review' ? 'review' : 'ready',Date.now());
      }
      if (unlinked) {
        const excerpt = edit.passages.join('\n');
        this.run(`INSERT OR IGNORE INTO entries(token,sheet,file,kind,source,title,message,team,teamName,caseId,state,created)
          VALUES(?,?,?,'unlinked',?,'有一部分改动需要回看','AI 未能定位事项对应的段落。可展开本次改动，补充或改写需要跟进的内容。',0,'',0,'review',?)`,
          fingerprint(sheet.id,'unlinked',excerpt),sheet.id,sheet.file,excerpt,Date.now());
      }
      const complete = edit.next === sheet.draft;
      this.run("UPDATE sheets SET base=?,draft=?,due=?,error='' WHERE id=?",complete ? '' : edit.next,complete ? '' : sheet.draft,complete ? null : Date.now(),sheet.id);
    });
  }
  markDone(entry,id) {
    this.atomic(() => {
      this.run("UPDATE entries SET state='done',caseId=?,detail='',finished=? WHERE seq=?",id,Date.now(),entry.seq);
      this.run('INSERT OR IGNORE INTO watches(caseId,entry,since,due) VALUES(?,?,?,0)',id,entry.seq,entry.created);
    });
  }
  async pollHistory() {
    if (!this.enabled || this.polling) return;
    const watch = this.one('SELECT * FROM watches WHERE due<=? ORDER BY due LIMIT 1',Date.now());
    if (!watch) return;
    this.polling = true;
    const generation = this.generation;
    try {
      const notes = await this.pmr([caseNumber(watch.caseId),'history']);
      if (generation !== this.generation) return;
      const entry = this.one('SELECT * FROM entries WHERE seq=?',watch.entry);
      this.atomic(() => {
        for (const note of notes.slice().reverse()) {
          const time = Date.parse(note.created_at);
          if (!Number.isFinite(time) || time < Math.floor(watch.since / 1000) * 1000 || !Number.isInteger(note.id)) continue;
          if (note.kind === 'system' && note.body === '创建事项') continue;
          if (typeof note.body !== 'string' || /\[Writer [a-f0-9]{20}\]/.test(note.body)) continue;
          const message = formatNote(note);
          if (!message) continue;
          this.run(`INSERT OR IGNORE INTO entries(token,sheet,file,kind,source,title,message,team,teamName,caseId,state,created,finished)
            VALUES(?,?,?,'activity',?,?,?,?,?,?,'done',?,?)`,'pmr:'+watch.caseId+':'+note.id,entry.sheet,entry.file,
            entry.source,entry.title,message,entry.team,entry.teamName,watch.caseId,time,time);
        }
        this.run("UPDATE watches SET due=?,error='' WHERE caseId=?",Date.now()+60000,watch.caseId);
      });
    } catch (e) {
      this.run('UPDATE watches SET due=?,error=? WHERE caseId=?',Date.now()+60000,e.message,watch.caseId);
    } finally { this.polling = false; }
  }
  async send(entry) {
    const marker = '[Writer ' + entry.token.slice(0,20) + ']';
    if (!this.run("UPDATE entries SET state='sending' WHERE seq=? AND state='ready'",entry.seq).changes) return;
    try {
      if (entry.kind === 'follow') {
        const item = await this.pmr([caseNumber(entry.caseId),'show']);
        if (item.status === '已完成' || (item.team_id || 0) !== entry.team) {
          this.run("UPDATE entries SET state='review',detail='事项状态或归属已变化' WHERE seq=?",entry.seq);
          return;
        }
        if (!this.enabled) {
          this.run("UPDATE entries SET state='skipped',detail='关闭工作模式时取消' WHERE seq=?",entry.seq);
          return;
        }
        await this.pmr([caseNumber(entry.caseId),'follow-up'],{message:entry.message+'\n'+marker});
        this.markDone(entry,entry.caseId);
      } else {
        const item = await this.pmr(['new'],{title:entry.title,description:entry.message+'\n'+marker,
          team_id:entry.team,executor:'人类',status:'待处理'});
        if (!Number.isInteger(item?.id)) throw Error('PMR 编号待核对');
        this.markDone(entry,item.id);
      }
    } catch (e) {
      // The write may have reached PMR. Reconcile by the durable marker, never blind-retry.
      this.run('UPDATE entries SET state=?,detail=? WHERE seq=?',e.rejected ? 'failed' : 'sending',e.message,entry.seq);
    }
  }
  async reconcile(entry) {
    const marker = '[Writer ' + entry.token.slice(0,20) + ']';
    try {
      if (entry.kind === 'new') {
        const rows = await this.pmr(['list','--queue','all','--q',marker]);
        const item = rows.find(r => r.description?.includes(marker));
        if (item) return this.markDone(entry,item.id);
      } else {
        const notes = await this.pmr([caseNumber(entry.caseId),'history']);
        if (notes.some(n => n.body?.includes(marker))) return this.markDone(entry,entry.caseId);
      }
    } catch (e) { this.run('UPDATE entries SET detail=? WHERE seq=?',e.message,entry.seq); }
    this.run("UPDATE entries SET state='uncertain' WHERE seq=?",entry.seq);
  }
}

function formatNote(note) {
  let fields;
  try { fields = JSON.parse(note.body); } catch {}
  if (note.kind === 'follow_up' && fields)
    return fields.message || [fields.done,fields.todo].filter(Boolean).join('\n') || '更新了附件';
  if (note.kind === 'change' && fields) {
    const names = {status:'状态',title:'标题',owner:'负责人',executor:'处理人',priority:'优先级',next_action:'下一步',team_id:'项目组',follow_up:'跟进时间'};
    return Object.entries(fields).map(([k,v]) => (names[k] || k)+'：'+(v?.from ?? '空')+' → '+(v?.to ?? '空')).join('\n');
  }
  return note.body || (note.images?.length ? '添加了附件' : '');
}
