// Đồng bộ tiến trình giữa các máy qua Supabase.
// Tệp này cung cấp window.claude.use("db" | "user") giống trang gốc, nên phần học trong index.html không cần biết dữ liệu nằm ở đâu.
// Khóa dưới đây là khóa công khai, chỉ gọi được hai hàm sync_get / sync_patch và phải có đúng mã đồng bộ.
{
  const URL_ = "https://onjducijqctmlliapagu.supabase.co/rest/v1/rpc/";
  const KEY = "sb_publishable_sLlf-pqI6-TG8DQXQjFaGQ_CnSTFfbh";
  const $ = i => document.getElementById(i);
  const store = {
    get: k => { try { return localStorage[k] || ""; } catch (_) { return ""; } },
    set: (k, v) => { try { v ? (localStorage[k] = v) : localStorage.removeItem(k); } catch (_) {} },
  };
  const clean = s => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const pretty = s => (s.match(/.{1,4}/g) || []).join("-");
  let code = clean(store.get("ccarCode"));

  // iOS có thể đóng băng trang giữa chừng, nên mọi lần gọi đều có hạn 15 giây rồi thử lại.
  async function call(fn, body, c = code) {
    const text = JSON.stringify(body), stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    try {
      const r = await fetch(URL_ + fn, {
        method: "POST", body: text, signal: stop.signal, keepalive: text.length < 15000,
        headers: { apikey: KEY, "content-type": "application/json", "x-sync-code": c },
      });
      if (!r.ok) throw 0;
      return await r.json(); // null khi mã không đúng
    } catch (_) {
      throw { code: "unavailable" };
    } finally { clearTimeout(t); }
  }

  function doc() {
    let v = 0, data = null, next, polling = false;
    const emit = () => { if (next) next({ exists: true, metadata: { fromCache: false }, data: () => data }); };
    const take = r => { if (r && r.data && r.v > v) { v = r.v; data = r.data; emit(); } };
    async function poll() {
      if (polling || document.hidden) return;
      polling = true;
      try {
        const r = await call("sync_get", { since: v });
        if (r) take(r); else $("sv").textContent = "Mã đồng bộ không còn dùng được. Kết quả tạm giữ trên máy này.";
      } catch (_) { if (!v) setTimeout(poll, 5000); }
      polling = false;
    }
    async function update(patch) {
      const r = await call("sync_patch", { patch });
      if (!r) throw { code: "permission_denied" };
      setTimeout(() => take(r));
    }
    return {
      onSnapshot(f) {
        next = f;
        poll();
        setInterval(poll, 20000);
        document.addEventListener("visibilitychange", poll);
        for (const x of ["focus", "online", "pageshow"]) addEventListener(x, poll);
      },
      update, set: update,
    };
  }

  // Hộp nhập mã. Trả về "me" khi có mã, null khi người dùng để sau.
  function openBox() {
    $("mi").value = pretty(code);
    $("mm").textContent = code ? "Máy này đang đồng bộ. Nhập mã này ở máy khác để dùng chung tiến trình." : "";
    $("mx").textContent = code ? "Đóng" : "Để sau";
    $("ma").showModal();
  }
  const id = () => code ? Promise.resolve("me") : new Promise(done => {
    if (store.get("ccarSkip")) return done(null);
    openBox();
    $("ma").addEventListener("close", () => done(null), { once: true });
  });
  window.claude = { use: async n => n == "user" ? { id } : { doc } };

  addEventListener("DOMContentLoaded", () => {
    $("mb").onclick = openBox;
    $("mx").onclick = () => { if (!code) store.set("ccarSkip", "1"); $("ma").close(); };
    $("mf").onsubmit = async v => {
      v.preventDefault();
      const c = clean($("mi").value);
      if (c && c == code) return $("ma").close();
      if (c.length != 16) { $("mm").textContent = "Mã gồm 16 ký tự, dạng XXXX-XXXX-XXXX-XXXX."; return; }
      $("mm").textContent = "Đang kiểm tra…";
      try {
        if (!await call("sync_get", { since: 0 }, c)) { $("mm").textContent = "Mã không đúng. Hãy kiểm tra lại từng ký tự."; return; }
      } catch (_) { $("mm").textContent = "Không kết nối được. Hãy kiểm tra mạng rồi thử lại."; return; }
      store.set("ccarCode", c); store.set("ccarSkip", "");
      location.reload();
    };
  });
}
