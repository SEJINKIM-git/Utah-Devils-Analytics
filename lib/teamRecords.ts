import type { SeasonTerm } from "@/lib/seasonTerms";

/**
 * 공식 팀 전적 (학기별).
 *
 * 대시보드의 승패는 원래 투수 기록의 승·패를 더한 값이었다. 하지만 투수에게 승패가 기록되지 않은 경기가 있으면
 * 팀 전적과 어긋난다 (2026: 투수 기록 합 4승 3패, 실제 4승 4패). 여기에 적힌 시즌은 이 값을 팀 전적으로 쓴다.
 * 적히지 않은 시즌·학기는 지금처럼 투수 기록 합을 쓴다.
 */
type TermRecord = { w: number; l: number };

export const OFFICIAL_TEAM_RECORDS: Record<string, Partial<Record<SeasonTerm, TermRecord>>> = {
  "2026": {
    Spring: { w: 3, l: 0 },
    Fall: { w: 1, l: 4 },
  },
};

/** 시즌 전체(term 없음)는 학기 전적의 합. 기록이 없으면 null */
export function getOfficialTeamRecord(season: string | null | undefined, term?: SeasonTerm | null): TermRecord | null {
  const terms = OFFICIAL_TEAM_RECORDS[String(season ?? "").trim()];
  if (!terms) return null;
  if (term) return terms[term] ?? null;
  const all = Object.values(terms).filter((record): record is TermRecord => Boolean(record));
  if (all.length === 0) return null;
  return { w: all.reduce((sum, record) => sum + record.w, 0), l: all.reduce((sum, record) => sum + record.l, 0) };
}
