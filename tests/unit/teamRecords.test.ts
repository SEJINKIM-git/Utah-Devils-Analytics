import { describe, expect, it } from "vitest";
import { getOfficialTeamRecord } from "@/lib/teamRecords";

describe("getOfficialTeamRecord", () => {
  it("2026 시즌 전체는 봄 3승 0패 + 가을 1승 4패 = 4승 4패", () => {
    expect(getOfficialTeamRecord("2026")).toEqual({ w: 4, l: 4 });
  });
  it("학기를 고르면 그 학기 전적", () => {
    expect(getOfficialTeamRecord("2026", "Spring")).toEqual({ w: 3, l: 0 });
    expect(getOfficialTeamRecord("2026", "Fall")).toEqual({ w: 1, l: 4 });
    expect(getOfficialTeamRecord("2026", "Summer")).toBeNull();
  });
  it("등록되지 않은 시즌은 null (투수 기록 합을 쓴다)", () => {
    expect(getOfficialTeamRecord("2025")).toBeNull();
    expect(getOfficialTeamRecord(null)).toBeNull();
  });
});
