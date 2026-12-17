// 섬피스 바다모험 문제 만들기(순수 함수: 화면·서버가 함께 씀). 서버 쪽 사본: supabase/functions/islands-student/problems.js
// 1단계는 1~2학년 덧셈·뺄셈을 그때그때 만든다. 나중에 학년·단원별 문제 꾸러미를 더할 때 LEVELS 와 makeQuestion 만 늘리면 된다.
//   pack = { ops: ["add", "sub"], levels: [1, 2] }  →  makeQuestion(pack) = { t: "7 + 8", a: 15 }

export const OPS = [
  { id: "add", label: "덧셈" },
  { id: "sub", label: "뺄셈" },
];

export const LEVELS = [
  { id: 1, label: "10까지", hint: "1학년 · 3 + 4, 9 − 5" },
  { id: 2, label: "받아올림·받아내림 한 자리", hint: "1학년 · 7 + 8, 15 − 9" },
  { id: 3, label: "두 자리와 한 자리", hint: "1학년 · 34 + 5, 47 − 6, 30 + 20" },
  { id: 4, label: "두 자리와 두 자리", hint: "2학년 · 23 + 45, 68 − 32 (받아올림 없음)" },
  { id: 5, label: "두 자리와 두 자리 (받아올림·받아내림)", hint: "2학년 · 38 + 47, 62 − 28" },
];

export const DEFAULT_PACK = { ops: ["add", "sub"], levels: [1, 2] };

/** 교사가 고른 값을 검사해 고친 꾸러미를 돌려준다. 맞지 않으면 null */
export function normPack(p) {
  if (!p || typeof p !== "object") return null;
  const ops = Array.isArray(p.ops) ? [...new Set(p.ops.filter((o) => OPS.some((x) => x.id === o)))] : [];
  const levels = Array.isArray(p.levels) ? [...new Set(p.levels.map(Number).filter((n) => LEVELS.some((x) => x.id === n)))].sort() : [];
  if (!ops.length || !levels.length) return null;
  return { ops, levels };
}

/** 꾸러미를 사람이 읽는 한 줄로: "덧셈·뺄셈 · 10까지, 받아올림·받아내림 한 자리" */
export function packLabel(p) {
  const n = normPack(p) || DEFAULT_PACK;
  return `${n.ops.map((o) => OPS.find((x) => x.id === o).label).join("·")} · ${n.levels.map((l) => LEVELS.find((x) => x.id === l).label).join(", ")}`;
}

const int = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

/** 수준·셈 하나에서 [왼쪽 수, 오른쪽 수] */
function pair(level, op, rnd) {
  switch (level) {
    case 1: {   // 합이 10 이하, 차는 0 이상(한 자리)
      if (op === "add") { const a = int(rnd, 1, 9); return [a, int(rnd, 1, 10 - a)]; }
      const a = int(rnd, 2, 10); return [a, int(rnd, 1, a)];
    }
    case 2: {   // 받아올림 있는 한 자리 덧셈(합 11~18), 십몇 − 한 자리 받아내림
      if (op === "add") { const a = int(rnd, 2, 9); return [a, int(rnd, Math.max(2, 11 - a), 9)]; }
      const b = int(rnd, 2, 9); const a = int(rnd, 11, 9 + b); return [a, b];   // a 의 일의 자리 < b
    }
    case 3: {   // 두 자리 ± 한 자리(받아올림·받아내림 없음) 또는 몇십 ± 몇십
      if (rnd() < 0.25) {
        if (op === "add") { const a = int(rnd, 1, 8); return [a * 10, int(rnd, 1, 9 - a) * 10]; }
        const a = int(rnd, 2, 9); return [a * 10, int(rnd, 1, a - 1) * 10];
      }
      const t = int(rnd, 1, 9), o = int(rnd, op === "add" ? 0 : 1, 8);
      return op === "add" ? [t * 10 + o, int(rnd, 1, 9 - o)] : [t * 10 + o, int(rnd, 1, o)];
    }
    case 4: {   // 두 자리 ± 두 자리, 자리마다 받아올림·받아내림 없음
      if (op === "add") {
        const t1 = int(rnd, 1, 8), t2 = int(rnd, 1, 9 - t1), o1 = int(rnd, 0, 9), o2 = int(rnd, 0, 9 - o1);
        return [t1 * 10 + o1, t2 * 10 + o2];
      }
      const t1 = int(rnd, 2, 9), t2 = int(rnd, 1, t1 - 1), o1 = int(rnd, 0, 9), o2 = int(rnd, 0, o1);
      return [t1 * 10 + o1, t2 * 10 + o2];
    }
    default: {  // 5: 두 자리 ± 두 자리, 일의 자리에서 받아올림·받아내림 있음, 답은 두 자리 이하
      if (op === "add") {
        const o1 = int(rnd, 2, 9), o2 = int(rnd, 10 - o1, 9), t1 = int(rnd, 1, 7), t2 = int(rnd, 1, 8 - t1);
        return [t1 * 10 + o1, t2 * 10 + o2];
      }
      const o1 = int(rnd, 0, 8), o2 = int(rnd, o1 + 1, 9), t1 = int(rnd, 2, 9), t2 = int(rnd, 1, t1 - 1);
      return [t1 * 10 + o1, t2 * 10 + o2];
    }
  }
}

/** 문제 하나: { t: "7 + 8", a: 15 }. 화면에는 t 와 " = ?" 를 붙여 보여 준다(빼기는 − 기호) */
export function makeQuestion(pack, rnd = Math.random) {
  const p = normPack(pack) || DEFAULT_PACK;
  const op = p.ops[Math.floor(rnd() * p.ops.length)];
  const level = p.levels[Math.floor(rnd() * p.levels.length)];
  const [a, b] = pair(level, op, rnd);
  return op === "add" ? { t: `${a} + ${b}`, a: a + b } : { t: `${a} − ${b}`, a: a - b };
}

/** 학생이 낸 답(글자·숫자)이 맞는지. 숫자가 아니면 틀림 */
export function isRight(q, input) {
  const s = String(input ?? "").trim();
  if (!/^\d{1,4}$/.test(s)) return false;
  return Number(s) === q.a;
}
