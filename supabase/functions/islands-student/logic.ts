// 섬피스 바다모험 학생 함수의 순수 도구(시험: logic.test.ts). DB 줄 ↔ 규칙(rules.js)의 칸 상태, 학생에게 보낼 판.
import { emptyTile } from "./rules.js";

export const SLUG = "islands";
export const APP_ENTRY_ID = "00000000-0000-4000-8000-00000000a99a";
export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type TileRow = { idx: number; o: number; l: number; g: string | null; p: Record<string, number> | null; rt: number[] | null; sn: number[] | null; ver: number };
export type Tile = { o: number; l: number; g: number; p: Record<string, number>; rt: number[]; sn: number[] };

/** DB 줄 → 칸 상태(보호 끝은 ms) */
export function rowToTile(r: TileRow): Tile {
  return { o: r.o ?? -1, l: r.l ?? 0, g: r.g ? new Date(r.g).getTime() : 0, p: { ...(r.p ?? {}) }, rt: [...(r.rt ?? [])], sn: [...(r.sn ?? [])] };
}
/** 칸 상태 → DB 에 고칠 값 */
export function tileToRow(t: Tile) {
  return { o: t.o, l: t.l, g: t.g ? new Date(t.g).toISOString() : null, p: t.p, rt: t.rt, sn: t.sn };
}
/** 칸 번호 순서의 칸 상태 목록(빠진 칸은 빈 칸) */
export function tilesFromRows(rows: TileRow[], n: number): Tile[] {
  const st: Tile[] = Array.from({ length: n }, () => emptyTile() as Tile);
  for (const r of rows) if (r.idx >= 0 && r.idx < n) st[r.idx] = rowToTile(r);
  return st;
}

/**
 * 학생에게 보낼 판: 칸마다 [주인, 깃발 높이, 우리가 모은 정답, 우리 항로(0/1), 우리가 걷은 안개(0/1), 보호 남은 초].
 * 다른 팀이 모은 정답·항로·안개는 보내지 않는다(우리 팀이 알 수 있는 것만).
 */
export function viewFor(st: Tile[], team: number, now: number): (number | Record<string, number>)[][] {
  return st.map((t) => {
    const row: (number | Record<string, number>)[] = [t.o, t.l, t.p[String(team)] ?? 0, t.rt.includes(team) ? 1 : 0, t.sn.includes(team) ? 1 : 0, t.g > now ? Math.ceil((t.g - now) / 1000) : 0];
    // 다른 모둠이 이 칸에 모은 정답(있을 때만 일곱째 값): 같은 섬 칸을 노리는 모둠을 화면에 보여 주려고
    const rv = Object.fromEntries(Object.entries(t.p).filter(([k, v]) => k !== String(team) && v > 0));
    if (Object.keys(rv).length) row.push(rv);
    return row;
  });
}

/** 학생이 낸 칸 번호: 판 안의 정수만 */
export function tileArg(v: unknown, n: number): number | null {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : null;
}
