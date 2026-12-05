import { getFuel } from "../../lib/fuel.js";

// GET /api/fuel  ราคาน้ำมันวันนี้ (JSON) ใช้ในกล่องหน้าแรกและเครื่องคำนวณค่าน้ำมัน
export async function onRequestGet({ env }) {
  const d = await getFuel(env);
  if (!d) return Response.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  return Response.json(d, { headers: { "cache-control": "public, max-age=900" } });
}
