const byId = id => document.getElementById(id);
const stateLabel = record => ({
  failed:'PMR 写入失败',review:'待确认',uncertain:'回执待核对',skipped:'已收起',ready:'等待写入',sending:'正在核对',
  done:({follow:'已跟进',activity:'PMR 动态',new:'已新建'})[record.kind]
})[record.state];
const number = id => 'PMR-' + String(id).padStart(5,'0');
const element = (tag,text) => Object.assign(document.createElement(tag),{textContent:text});

export function setupWorkMode({post,flush,editor}) {
  const open = byId('work-open'), dialog = byId('work-log'), toggle = byId('work-enabled');
  const list = byId('work-entries'), more = byId('work-more'), refresh = byId('work-refresh');
  const status = byId('work-status'), bubble = byId('work-bubble');
  let cursor, oldest, timer, polling = false, changing = false, historyVersion = 0;
  const get = async url => {
    const r = await fetch(url,{cache:'no-store'});
    if (!r.ok) throw Error('暂时无法读取工作记录');
    return r.json();
  };
  function drawState(s) {
    if (!changing) toggle.checked = s.enabled;
    open.textContent = '工作记录' + (s.review ? ' · '+s.review+' 待查看' : '');
    status.textContent = s.error ? '等待重试 · '+s.error :
      s.syncError ? 'PMR 动态等待同步 · '+s.syncError :
      s.review ? s.review+' 条记录待查看' :
      s.pending ? '已保存，等待整理' : s.enabled ? '工作模式已开启' : '工作模式已关闭';
  }
  async function poll() {
    if (polling || changing || document.hidden) return;
    polling = true;
    try {
      const s = await get('/api/work'+(cursor === undefined ? '' : '?since='+cursor));
      drawState(s);
      if (cursor !== undefined && s.cursor > cursor) {
        const rec = s.notices[0];
        if (dialog.open) refresh.hidden = false;
        else if (rec && s.enabled) {
          const count = s.cursor - cursor;
          const summary = stateLabel(rec)+' · '+(rec.kind === 'activity' ? rec.message : rec.title)+' · '+rec.teamName;
          const text = count > 1 ? summary+'（共 '+count+' 条）' : summary;
          bubble.hidden = false;
          byId('work-bubble-text').textContent = text.length > 85 ? text.slice(0,84)+'…' : text;
          clearTimeout(timer);
          timer = setTimeout(() => {bubble.hidden = true;},5000);
        }
      }
      cursor = s.cursor;
    } catch { if (dialog.open) status.textContent = '工作记录暂时无法连接，稍后自动重试'; }
    finally { polling = false; }
  }
  function actionButton(li,label,seq,action) {
    const b = element('button',label);
    b.type = 'button'; b.className = 'act';
    b.onclick = async () => {
      b.disabled = true;
      try {drawState(await post('/api/work/decision',{seq,action})); await load();}
      catch (e) {status.textContent=e.message;}
      finally {b.disabled=false;}
    };
    li.append(b);
  }
  function render(rec) {
    const li = document.createElement('li');
    const date = new Date(rec.finished || rec.created).toLocaleString('zh-CN',{hour12:false});
    li.append(element('span',[date,stateLabel(rec),rec.teamName,rec.caseId ? number(rec.caseId) : ''].filter(Boolean).join(' · ')),
      element('strong',rec.title),element('p',rec.message));
    const source = document.createElement('details');
    source.append(element('summary',(rec.kind === 'unlinked' ? '本次改动 · ' : '原文 · ')+rec.file),element('blockquote',rec.source));
    li.append(source);
    if (rec.detail) li.append(element('p',rec.detail));
    if (rec.state === 'review' && rec.kind !== 'unlinked') actionButton(li,'作为个人事项新建',rec.seq,'personal');
    if (rec.state === 'failed') actionButton(li,'重试写入',rec.seq,'retry');
    if (rec.state === 'uncertain') actionButton(li,'核对 PMR 回执',rec.seq,'check');
    if (['review','uncertain','failed'].includes(rec.state)) actionButton(li,'收起',rec.seq,'dismiss');
    return li;
  }
  async function load(append=false) {
    const version = ++historyVersion;
    more.disabled = true;
    try {
      const {entries} = await get('/api/work/history'+(append ? '?before='+oldest : ''));
      if (version !== historyVersion) return;
      if (!append) list.replaceChildren();
      for (const rec of entries) list.append(render(rec));
      if (!list.children.length) list.append(element('li','还没有工作记录。'));
      oldest = entries.at(-1)?.seq;
      more.hidden = entries.length !== 50;
      refresh.hidden = true;
    } catch (e) {status.textContent = e.message;}
    finally {more.disabled=false;}
  }
  async function show() {
    bubble.hidden = true;
    dialog.showModal();
    await poll();
    await load();
  }
  toggle.onchange = async () => {
    const enabled = toggle.checked;
    changing = true; toggle.disabled = true;
    try {
      await flush();
      if (byId('saved').textContent === '未能保存') throw Error('请先保存当前稿件');
      drawState(await post('/api/work',{enabled}));
    } catch (e) {toggle.checked = !enabled;status.textContent = e.message;}
    finally {changing = false;toggle.disabled = false;}
  };
  byId('work-close').onclick = () => dialog.close();
  dialog.addEventListener('close',() => editor.focus({preventScroll:true}));
  open.hidden = false;
  open.onclick = byId('work-bubble-open').onclick = show;
  more.onclick = () => load(true);
  refresh.onclick = () => load();
  document.addEventListener('visibilitychange',poll);
  setInterval(poll,3000);
  poll();
}
