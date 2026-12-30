'use strict';
// 瀏覽器內的資料庫：acts 放活動，pics 放照片（存位元組，Safari 不收 Blob），kv 放設定。
const DB = (() => {
  const STORES = ['acts', 'pics', 'kv']; let p;
  const late = (q, ms) => { let t; return Promise.race([q, new Promise((_, no) => { t = setTimeout(() => no(new Error('儲存空間沒有回應')), ms); })]).finally(() => clearTimeout(t)); };
  const open = () => p ??= late(new Promise((ok, no) => {
    const r = indexedDB.open('yearbook', 2);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, s === 'acts' ? { keyPath: 'id' } : undefined); };
    r.onsuccess = () => { r.result.onclose = () => { p = null; }; r.result.onversionchange = () => { r.result.close(); p = null; }; ok(r.result); };
    r.onerror = () => no(r.error);
  }), 6000).catch(e => { p = null; throw e; });
  const once = async (mode, fn) => {
    const db = await open();
    return late(new Promise((ok, no) => { const t = db.transaction(STORES, mode), o = {}; t.oncomplete = () => ok(o.v); t.onabort = () => no(t.error || new Error('寫入中斷')); fn(t, o); }), 20000);
  };
  // 切換 App 後 Safari 可能中斷連線，失敗時重新連線再試一次。
  async function tx(...a) {
    try { return await once(...a); } catch (e) { if (e?.name === 'QuotaExceededError') throw e; const old = p; p = null; old?.then(d => d.close(), () => {}); return once(...a); }
  }
  const read = (s, k) => tx('readonly', (t, o) => { const q = t.objectStore(s); (k === undefined ? q.getAll() : q.get(k)).onsuccess = e => { o.v = e.target.result; }; });
  return {
    all: () => read('acts'), pic: id => read('pics', id), kv: k => read('kv', k),
    picIds: () => tx('readonly', (t, o) => { t.objectStore('pics').getAllKeys().onsuccess = e => { o.v = e.target.result; }; }),
    setKv: (k, v) => tx('readwrite', t => { t.objectStore('kv').put(v, k); }),
    save: (act, pics = []) => tx('readwrite', t => { t.objectStore('acts').put(act); for (const [id, v] of pics) t.objectStore('pics').put(v, id); }),
    putPic: (id, v) => tx('readwrite', t => { t.objectStore('pics').put(v, id); }),
    dropPic: id => tx('readwrite', t => { t.objectStore('pics').delete(id); }),
    // 讀取、比較、寫回在同一個交易裡，編輯和同步才不會互相蓋掉。
    merge: list => tx('readwrite', (t, o) => { const s = t.objectStore('acts'); o.v = 0; for (const a of list) s.get(a.id).onsuccess = e => { const l = e.target.result; if (!l || (a.updated || 0) > (l.updated || 0)) { s.put(a); o.v++; } }; }),
    clear: () => tx('readwrite', t => { for (const s of STORES) t.objectStore(s).clear(); }),
  };
})();
