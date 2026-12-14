import { describe, expect, it } from "vitest";
import { isSeasonRemainderRow, selectEffectiveBattingRows, selectEffectiveStatRows } from "@/lib/statRows";
import { computeObp, eraFromInnings, sumInnings } from "@/lib/statFormulas";

type Row = { id: number; player_id: number; season: string; game_id: number | null; ip: number };

describe("selectEffectiveStatRows", () => {
  it("경기별 행이 있는 선수·시즌은 요약 행을 버린다 (2026 이중 집계)", () => {
    const rows: Row[] = [
      { id: 1, player_id: 83, season: "2026", game_id: 27, ip: 1.0 },
      { id: 2, player_id: 83, season: "2026", game_id: 28, ip: 3.0 },
      { id: 3, player_id: 83, season: "2026", game_id: null, ip: 1.0 },
      { id: 4, player_id: 83, season: "2026", game_id: null, ip: 3.0 },
    ];
    expect(selectEffectiveStatRows(rows).map((r) => r.id)).toEqual([1, 2]);
  });

  it("경기별 행이 없는 시즌은 요약 행을 그대로 쓴다", () => {
    const rows: Row[] = [
      { id: 1, player_id: 1, season: "2023", game_id: null, ip: 46.2 },
      { id: 2, player_id: 1, season: "2026", game_id: 5, ip: 2 },
    ];
    expect(selectEffectiveStatRows(rows).map((r) => r.id)).toEqual([1, 2]);
  });

  it("다른 선수의 행에는 영향이 없다", () => {
    const rows: Row[] = [
      { id: 1, player_id: 1, season: "2026", game_id: 5, ip: 2 },
      { id: 2, player_id: 2, season: "2026", game_id: null, ip: 4 },
    ];
    expect(selectEffectiveStatRows(rows).map((r) => r.id)).toEqual([1, 2]);
  });

  it("null/빈 입력을 안전하게 처리한다", () => {
    expect(selectEffectiveStatRows(null)).toEqual([]);
    expect(selectEffectiveStatRows(undefined)).toEqual([]);
  });
});

describe("시즌 최종 합산 (요약 행이 경기별 합보다 큰 경우)", () => {
  const bat = (id: number, game_id: number | null, pa: number, ab: number, hits: number, bb: number, hbp: number, sf: number | null = null) => ({
    id, player_id: 16, season: "2026", game_id, pa, ab, runs: 0, hits, doubles: 0, triples: 0, hr: 0, rbi: 0, bb, hbp, so: 0, sb: 0, sf,
  });

  it("타자: 경기별 행은 그대로 두고 차이만 보정 행으로 더해 합계가 최종 합산과 같아진다", () => {
    const rows = [bat(1, 27, 4, 3, 2, 1, 0), bat(2, 28, 4, 3, 1, 1, 0), bat(3, 29, 4, 3, 1, 1, 0), bat(4, null, 24, 17, 8, 6, 0)];
    const out = selectEffectiveBattingRows(rows);
    expect(out.filter((r) => r.game_id !== null).map((r) => r.id)).toEqual([1, 2, 3]);
    const extra = out.filter(isSeasonRemainderRow);
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({ game_id: null, pa: 12, ab: 8, hits: 4, bb: 3 });
    const sum = (k: "pa" | "ab" | "hits" | "bb" | "hbp" | "obp_den") => out.reduce((s, r) => s + r[k], 0);
    expect([sum("pa"), sum("ab"), sum("hits"), sum("bb")]).toEqual([24, 17, 8, 6]);
    // 시즌 합산 파일 기준 출루율 (안타+볼넷+사구) ÷ 타석 = 14/24
    expect(computeObp({ hits: sum("hits"), bb: sum("bb"), hbp: sum("hbp"), obp_den: sum("obp_den") })).toBeCloseTo(14 / 24, 6);
  });

  it("투수: 이닝은 아웃 수로 빼고 더한다 (5.2 − 2.1 = 3.1)", () => {
    const pit = (id: number, game_id: number | null, ip: number, er: number, w = 0) => ({
      id, player_id: 16, season: "2026", game_id, w, l: 0, sv: 0, hld: 0, ip, ha: 0, runs_allowed: 0, er, bb: 0, hbp: 0, so: 0, hr_allowed: 0,
    });
    const out = selectEffectiveStatRows([pit(1, 27, 1.1, 0), pit(2, 28, 1.0, 0), pit(3, null, 5.2, 1, 1)]);
    expect(out.find(isSeasonRemainderRow)).toMatchObject({ ip: 3.1, er: 1, w: 1 });
    const innings = sumInnings(out.map((r) => r.ip));
    expect(innings).toBeCloseTo(17 / 3, 6);
    expect(eraFromInnings(out.reduce((s, r) => s + r.er, 0), innings)).toBeCloseTo((1 * 5) / (17 / 3), 6);
  });

  it("요약 행이 경기별 합과 같은 값이거나, 더 작거나, 전부 0이면 보정 행을 만들지 않는다", () => {
    expect(selectEffectiveStatRows([bat(1, 27, 4, 3, 1, 1, 0), bat(2, null, 4, 3, 1, 1, 0)]).map((r) => r.id)).toEqual([1]);
    expect(selectEffectiveStatRows([bat(1, 27, 4, 3, 1, 1, 0), bat(2, null, 3, 3, 1, 0, 0)]).map((r) => r.id)).toEqual([1]);
    expect(selectEffectiveStatRows([bat(1, 27, 4, 3, 1, 1, 0), bat(2, null, 0, 0, 0, 0, 0)]).map((r) => r.id)).toEqual([1]);
  });

  it("기록지 값이 최종 합산과 달라도 합계는 최종 합산을 따른다 (타석이 같아도, 보정 값이 음수여도)", () => {
    const out = selectEffectiveStatRows([bat(1, 27, 9, 7, 3, 2, 0), bat(2, null, 9, 7, 4, 1, 0)]);
    expect(out.find(isSeasonRemainderRow)).toMatchObject({ pa: 0, ab: 0, hits: 1, bb: -1 });
    expect(out.reduce((s, r) => s + r.hits, 0)).toBe(4);
    expect(out.reduce((s, r) => s + r.bb, 0)).toBe(1);
  });
});
