import { type ObpRow, inningsDecimal, obpDenominator } from "@/lib/statFormulas";

/**
 * 같은 선수·시즌에 "시즌 요약 행(game_id 없음)"과 "경기별 행(game_id 있음)"이 함께 있을 때의 규칙.
 *
 *  1. 경기별 행은 항상 쓴다.
 *  2. 요약 행 합계가 경기별 행 합계보다 작거나(타자 = 타석, 투수 = 아웃 수 기준) 기록이 전부 0이면 요약 행은 버린다.
 *     (명단 등록용 0 행, 시즌 도중에 올린 오래된 요약)
 *  3. 그렇지 않으면 그 요약은 "시즌 최종 합산"이다. 기록지가 없는 경기까지 포함한 공식 값이므로
 *     차이(요약 − 경기별 합)를 담은 보정 행 하나를 더해 합계가 최종 합산과 정확히 같아지게 한다.
 *     기록지 값이 합산과 다르면 보정 값이 음수일 수 있다 (합계는 항상 최종 합산을 따른다).
 *     차이가 전혀 없으면 보정 행을 만들지 않는다 (2026 이중 집계: 요약 행이 경기별 행과 같은 값).
 *     경기별 추이·차트는 기록지가 있는 경기만 그대로 보여 준다.
 *  4. 경기별 행이 없는 시즌(2022~2025 시즌 누적 파일)은 요약 행을 그대로 쓴다.
 *
 * 보정 행은 game_id가 없고 season_remainder: true 이다. 모든 기록 조회는 합산 전에 이 함수를 거친다.
 */
type StatRowKey = {
  player_id: number | string | null;
  season?: string | null;
  game_id?: number | string | null;
};

const BATTING_COUNT_FIELDS = ["pa", "ab", "runs", "hits", "doubles", "triples", "hr", "rbi", "bb", "hbp", "so", "sb"] as const;
const PITCHING_COUNT_FIELDS = ["w", "l", "sv", "hld", "ha", "runs_allowed", "er", "bb", "hbp", "so", "hr_allowed"] as const;
/** 구분 정보 — 보정 행에서는 알 수 없으므로 비운다 (출루율 분모는 과거 방식 ÷ 타석) */
const UNKNOWN_IN_REMAINDER = ["sf", "sh", "ci", "pitches"] as const;

type Loose = Record<string, unknown>;
const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const hasGameId = (row: StatRowKey) => row.game_id !== null && row.game_id !== undefined;
const outsOf = (row: Loose) => Math.round(inningsDecimal(row.ip as number | string | null) * 3);
const isBattingRow = (row: Loose) => "pa" in row || "ab" in row;
const volumeOf = (rows: Loose[]) =>
  rows.reduce((sum: number, row) => sum + (isBattingRow(row) ? num(row.pa) : outsOf(row)), 0);

/** 보정 행(시즌 최종 합산 − 경기별 합)인지 */
export function isSeasonRemainderRow(row: unknown): boolean {
  return Boolean(row && typeof row === "object" && (row as Loose).season_remainder === true);
}

function buildRemainderRow<T extends StatRowKey>(summaryRows: T[], gameRows: T[]): T {
  const base = summaryRows[0] as unknown as Loose;
  const batting = isBattingRow(base);
  const total = (rows: T[], field: string) => rows.reduce((sum, row) => sum + num((row as unknown as Loose)[field]), 0);
  const out: Loose = { ...base, game_id: null, games: null, season_remainder: true };
  for (const field of batting ? BATTING_COUNT_FIELDS : PITCHING_COUNT_FIELDS) {
    out[field] = total(summaryRows, field) - total(gameRows, field);
  }
  for (const field of UNKNOWN_IN_REMAINDER) if (field in out) out[field] = null;
  if (!batting) {
    // 여기까지 왔다면 요약 아웃 수 ≥ 경기별 아웃 수
    const outs = volumeOf(summaryRows as unknown as Loose[]) - volumeOf(gameRows as unknown as Loose[]);
    out.ip = Number(`${Math.floor(outs / 3)}.${outs % 3}`);
  }
  return out as unknown as T;
}

export function selectEffectiveStatRows<T extends StatRowKey>(rows: T[] | null | undefined): T[] {
  if (!rows || rows.length === 0) return [];
  const key = (row: T) => `${row.player_id ?? ""}|${String(row.season ?? "").trim()}`;
  const gameRowsByKey = new Map<string, T[]>();
  for (const row of rows) {
    if (!hasGameId(row)) continue;
    const list = gameRowsByKey.get(key(row));
    if (list) list.push(row);
    else gameRowsByKey.set(key(row), [row]);
  }
  if (gameRowsByKey.size === 0) return rows;

  const summaryRowsByKey = new Map<string, T[]>();
  const result: T[] = [];
  for (const row of rows) {
    const k = key(row);
    if (hasGameId(row) || !gameRowsByKey.has(k)) {
      result.push(row);
      continue;
    }
    const list = summaryRowsByKey.get(k);
    if (list) list.push(row);
    else summaryRowsByKey.set(k, [row]);
  }
  for (const [k, summaryRows] of summaryRowsByKey) {
    const gameRows = gameRowsByKey.get(k)!;
    const loose = summaryRows as unknown as Loose[];
    const fields = isBattingRow(loose[0]) ? BATTING_COUNT_FIELDS : PITCHING_COUNT_FIELDS;
    const hasActivity = volumeOf(loose) > 0 || loose.some((row) => fields.some((field) => num(row[field]) !== 0));
    if (!hasActivity || volumeOf(loose) < volumeOf(gameRows as unknown as Loose[])) continue;
    const remainder = buildRemainderRow(summaryRows, gameRows) as unknown as Loose;
    const differs = fields.some((field) => num(remainder[field]) !== 0) || (!isBattingRow(remainder) && outsOf(remainder) !== 0);
    if (differs) result.push(remainder as unknown as T);
  }
  return result;
}

/** 타격 행에 출루율 분모(obp_den)를 붙인다. 합산하는 곳에서는 이 값을 더해 출루율을 계산한다. */
export function withObpDenominator<T extends ObpRow>(rows: T[]): Array<T & { obp_den: number }> {
  return rows.map((row) => ({ ...row, obp_den: obpDenominator(row) }));
}

/** 타격 기록 조회용: 이중 집계 제거 + 출루율 분모 */
export function selectEffectiveBattingRows<T extends StatRowKey & ObpRow>(
  rows: T[] | null | undefined
): Array<T & { obp_den: number }> {
  return withObpDenominator(selectEffectiveStatRows(rows));
}
