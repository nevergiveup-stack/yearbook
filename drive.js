'use strict';
// Google 登入與 Drive 同步。權限只有 drive.file：只碰得到這個工具自己建立的檔案。
// 每張照片是「年記」資料夾裡的一個圖檔，活動、心得和設定在同一個「年記資料.json」。
const Drive = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
  const FOLDER = '年記', FIELDS = 'id,appProperties';
  const clientId = window.YB_CONFIG?.clientId || '';
  const KEY = 'yb-token';
  let token = null, client = null, waiting = null;
  try { token = JSON.parse(localStorage.getItem(KEY)); } catch {}

  const keep = t => {
    token = t;
    try { t ? localStorage.setItem(KEY, JSON.stringify(t)) : localStorage.removeItem(KEY); } catch {}
  };
  const ready = () => !!token && token.until > Date.now() + 60e3;

  if (clientId) {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => {
      client = google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: SCOPE,
        callback: r => {
          const w = waiting; waiting = null;
          if (r.error) return w?.no(new Error('Google 登入沒有完成'));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return w?.no(new Error('需要勾選 Drive 權限才能存檔'));
          keep({ value: r.access_token, until: Date.now() + r.expires_in * 1000 });
          w?.ok();
        },
        error_callback: e => {
          const w = waiting; waiting = null;
          w?.no(new Error(e.type === 'popup_failed_to_open' ? '登入視窗被瀏覽器擋住了，請允許彈出視窗' : 'Google 登入沒有完成'));
        },
      });
    };
    document.head.append(s);
  }

  // 必須直接由點擊觸發，否則瀏覽器會擋掉登入視窗。
  const signIn = hint => new Promise((ok, no) => {
    if (!client) return no(new Error('Google 登入還沒載入，請稍後再試'));
    waiting = { ok, no };
    client.requestAccessToken({ prompt: '', ...(hint && { login_hint: hint }) });
  });

  async function call(url, opt = {}) {
    if (!ready()) throw new Error('需要重新登入');
    const r = await fetch(url, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${token.value}` } });
    if (r.ok) return r;
    if (r.status === 401) keep(null);
    const body = await r.json().catch(() => null);
    const reason = body?.error?.errors?.[0]?.reason || '';
    const e = new Error(r.status === 401 ? '需要重新登入' : reason === 'storageQuotaExceeded' ? 'Google Drive 空間不足' : `Drive 沒有回應（${r.status}）`);
    e.status = r.status;
    throw e;
  }
  const json = (url, opt) => call(url, opt).then(r => r.json());
  const send = (url, method, meta) => json(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) });

  async function list(q) {
    const out = []; let pageToken = '';
    do {
      const p = new URLSearchParams({ q, pageSize: '1000', fields: `nextPageToken,files(${FIELDS})`, orderBy: 'createdTime', ...(pageToken && { pageToken }) });
      const r = await json(`${API}/files?${p}`);
      out.push(...r.files); pageToken = r.nextPageToken || '';
    } while (pageToken);
    return out;
  }
  const mine = kind => list(`appProperties has { key='yb' and value='${kind}' } and trashed = false`);

  function upload(meta, blob, id) {
    const b = 'yb' + crypto.randomUUID();
    const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${blob.type}\r\n\r\n`, blob, `\r\n--${b}--`]);
    return json(`${UP}/files${id ? '/' + id : ''}?uploadType=multipart&fields=${FIELDS}`, {
      method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body,
    });
  }
  async function folder() {
    const [f] = await mine('folder');
    return f?.id || (await send(`${API}/files?fields=id`, 'POST', {
      name: FOLDER, mimeType: 'application/vnd.google-apps.folder', appProperties: { yb: 'folder' },
    })).id;
  }

  /* ---------- 同步 ---------- */
  const clean = ({ dirty, sample, ...a }) => a;
  const pack = (acts, settings) => JSON.stringify({ yearbook: 1, settings, acts: acts.map(clean).sort((x, y) => x.id < y.id ? -1 : 1) });
  const newer = (a, b) => (b?.updated || 0) > (a?.updated || 0) ? b : a;
  const picMeta = (id, act, type) => ({
    name: `${act.start} ${act.title || '照片'}`.replace(/[\\/:*?"<>|\s]+/g, ' ').slice(0, 60).trim() + (type === 'image/webp' ? '.webp' : type === 'image/png' ? '.png' : '.jpg'),
    description: act.note || '', appProperties: { yb: 'pic', id },
  });

  async function run(tick = () => {}) {
    const folderId = await folder(); await DB.setKv('folder', folderId);
    const files = {}; for (const f of await mine('pic')) if (f.appProperties?.id) files[f.appProperties.id] ??= f.id;
    await DB.setKv('files', files);

    // 1. 先上傳照片，資料檔才不會指向還沒上傳的照片
    const acts = await DB.all(), have = new Set(await DB.picIds());
    const todo = acts.filter(a => !a.deleted).flatMap(a => a.photos.filter(p => !files[p] && have.has(p)).map(p => [p, a]));
    for (const [i, [id, act]] of todo.entries()) {
      tick(todo.length - i);
      const v = await DB.pic(id); if (!v || files[id]) continue;
      files[id] = (await upload({ ...picMeta(id, act, v.type), parents: [folderId] }, new Blob([v.bytes], { type: v.type }))).id;
      await DB.setKv('files', files);
    }

    // 2. 活動與設定：每一筆各自比較修改時間，較新的為準。刪除也是一種修改，所以不會被舊資料救回來
    const data = await mine('data'), remote = new Map(); let set = null;
    for (const f of data) {
      const j = await json(`${API}/files/${f.id}?alt=media`);
      set = newer(set, j.settings); for (const a of j.acts || []) remote.set(a.id, newer(remote.get(a.id), a));
    }
    const got = await DB.merge([...remote.values()]);
    const local = await DB.all(), mySet = await DB.kv('settings'), settings = newer(set, mySet) || null;
    const newSet = settings && settings !== mySet; if (newSet) await DB.setKv('settings', settings);
    const text = pack(local, settings);
    if (!data.length || text !== pack([...remote.values()], set)) {
      const meta = { name: '年記資料.json', appProperties: { yb: 'data' } };
      await upload(data[0] ? meta : { ...meta, parents: [folderId] }, new Blob([text], { type: 'application/json' }), data[0]?.id);
    }
    await DB.setKv('synced', Object.fromEntries(local.map(a => [a.id, a.updated || 0])));
    await DB.setKv('syncedSet', settings?.updated || 0);

    // 3. 使用者刪掉的照片移到 Drive 垃圾桶；還在復原時間內的先不動
    const used = new Set(local.filter(a => !a.deleted).flatMap(a => a.photos));
    const gone = new Set(local.flatMap(a => [...(a.gone || []), ...(a.deleted && Date.now() - a.deleted > 8500 ? a.photos : [])]).filter(p => !used.has(p)));
    for (const id of gone) {
      if (files[id]) { await send(`${API}/files/${files[id]}`, 'PATCH', { trashed: true }).catch(e => { if (e.status !== 404) throw e; }); delete files[id]; }
      if (have.has(id)) await DB.dropPic(id);
    }
    await DB.setKv('files', files);
    return got > 0 || !!newSet || todo.length > 0 || gone.size > 0;
  }

  return {
    enabled: !!clientId, ready, signIn,
    // 只忘記登入，不撤銷授權；撤銷會讓工具失去對舊檔案的存取權。
    signOut: () => keep(null),
    account: async () => (await json(`${API}/about?fields=user(emailAddress)`)).user.emailAddress,
    sync: tick => navigator.locks ? navigator.locks.request('yb-sync', () => run(tick)) : run(tick),
    download: id => call(`${API}/files/${id}?alt=media`).then(r => r.blob()),
  };
})();
