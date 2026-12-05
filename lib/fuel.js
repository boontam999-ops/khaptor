// ราคาน้ำมันวันนี้ จาก API สาธารณะของบางจาก (ราคาขายปลีก กทม.)
// เก็บ cache 30 นาที และเก็บชุดล่าสุดที่ดึงได้ใน KV ไว้ใช้ตอน API ล่ม
const SRC = "https://oil-price.bangchak.co.th/ApiOilPrice2/th";
const CACHE_KEY = "https://khaptor.internal/fuel/v1";
const TTL = 1800;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = v => (typeof v === "number" && isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);

// กลุ่มน้ำมัน ใช้จัดตารางและเลือกค่าเริ่มต้นให้เครื่องคำนวณ
export function fuelGroup(name) {
  if (/ดีเซล/.test(name)) return "diesel";
  if (/E85/i.test(name)) return "e85";
  if (/E20/i.test(name)) return "e20";
  if (/91/.test(name)) return "g91";
  if (/95/.test(name)) return "g95";
  return "premium";
}

function parse(raw) {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || !row.OilList) throw new Error("no OilList");
  const list = typeof row.OilList === "string" ? JSON.parse(row.OilList) : row.OilList;
  const items = list.map(o => ({
    name: String(o.OilName || "").trim(),
    yesterday: num(o.PriceYesterday), today: num(o.PriceToday), tomorrow: num(o.PriceTomorrow),
  })).filter(o => o.name && o.today);
  if (items.length < 3) throw new Error("too few items");
  items.forEach(o => { o.group = fuelGroup(o.name); });
  return {
    source: "บางจาก", sourceUrl: "https://www.bangchak.co.th/th/oilprice",
    date: String(row.OilDateNow || ""),          // วันที่ (พ.ศ.) dd/mm/yyyy
    effective: String(row.OilRemark2 || ""),     // "ราคามีผล ณ วันที่ ..."
    remark: String(row.OilRemark || ""),
    items, fetched: new Date().toISOString(),
  };
}

export async function getFuel(env) {
  const cache = caches.default;
  const hit = await cache.match(CACHE_KEY);
  if (hit) return hit.json();
  let data;
  try {
    const r = await fetch(SRC, { headers: { accept: "application/json", "user-agent": "khaptor.com fuel widget" }, cf: { cacheTtl: 600 } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    data = parse(await r.json());
    if (env.SETTINGS) await env.SETTINGS.put("fuel:last", JSON.stringify(data));
  } catch (e) {
    const last = env.SETTINGS && await env.SETTINGS.get("fuel:last", "json");
    if (!last) return null;
    data = { ...last, stale: true };
  }
  await cache.put(CACHE_KEY, new Response(JSON.stringify(data), {
    headers: { "content-type": "application/json", "cache-control": `public, max-age=${data.stale ? 300 : TTL}` },
  }));
  return data;
}

const diff = (a, b) => {
  if (a == null || b == null) return "";
  const d = Math.round((a - b) * 100) / 100;
  if (!d) return '<span class="fd same">คงที่</span>';
  return `<span class="fd ${d > 0 ? "up" : "down"}">${d > 0 ? "▲ +" : "▼ "}${d.toFixed(2)}</span>`;
};

// ตารางราคา (HTML) ใช้ทั้งหน้า /fuel-price และกล่องสรุป
export function fuelTable(d) {
  if (!d) return '<p class="lead">ขออภัย ดึงราคาน้ำมันไม่ได้ในขณะนี้ ลองใหม่อีกครั้งภายหลัง</p>';
  const hasTomorrow = d.items.some(o => o.tomorrow != null && o.tomorrow !== o.today);
  const rows = d.items.map(o => `<tr><th scope="row">${esc(o.name)}</th><td class="fp">${o.today.toFixed(2)}</td><td>${diff(o.today, o.yesterday)}</td>` +
    (hasTomorrow ? `<td class="fp-t">${o.tomorrow != null ? o.tomorrow.toFixed(2) + " " + diff(o.tomorrow, o.today) : "-"}</td>` : "") + "</tr>").join("");
  return `<div class="fuel-meta"><b>${esc(d.effective || "ราคาวันที่ " + d.date)}</b>${d.stale ? ' · <span class="fd up">แสดงราคาล่าสุดที่ดึงได้</span>' : ""}</div>` +
    `<div class="fuel-wrap"><table class="fuel-table"><thead><tr><th>ชนิดน้ำมัน</th><th>วันนี้ (บาท/ลิตร)</th><th>เทียบเมื่อวาน</th>${hasTomorrow ? "<th>พรุ่งนี้</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>` +
    `<p class="fuel-note">${esc(d.remark)} ที่มา: <a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener nofollow">ราคาประกาศของ${esc(d.source)}</a> · ราคาปั๊มอื่นอาจต่างกันเล็กน้อย · อัปเดตอัตโนมัติ</p>`;
}

export function fuelTitleDate(d) {
  return d && d.date ? d.date : "";
}

export { esc as fuelEsc };
