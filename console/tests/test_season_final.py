"""시즌 최종 합산: 요약 행이 경기별 합보다 크면 차이를 보정 행으로 더한다 (lib/statRows.ts 와 같은 규칙)."""
import pandas as pd
import pytest

from core.aggregate import season_batting, season_pitching

PLAYERS = pd.DataFrame([{"id": 16, "number": 35, "name": "가선수", "is_pitcher": True}])


def bat(game_id, pa, ab, hits, bb):
    return {"player_id": 16, "season": "2026", "game_id": game_id, "pa": pa, "ab": ab, "runs": 0, "hits": hits, "doubles": 0,
            "triples": 0, "hr": 0, "rbi": 0, "bb": bb, "hbp": 0, "so": 0, "sb": 0, "sf": None}


def pit(game_id, ip, er, w=0):
    return {"player_id": 16, "season": "2026", "game_id": game_id, "w": w, "l": 0, "sv": 0, "hld": 0, "ip": ip, "ha": 0,
            "runs_allowed": 0, "er": er, "bb": 0, "hbp": 0, "so": 0, "hr_allowed": 0}


def test_batting_total_equals_season_final():
    raw = pd.DataFrame([bat(27, 4, 3, 2, 1), bat(28, 4, 3, 1, 1), bat(29, 4, 3, 1, 1), bat(None, 24, 17, 8, 6)])
    row = season_batting(raw, PLAYERS).iloc[0]
    assert (row.pa, row.ab, row.hits, row.bb, row.g) == (24, 17, 8, 6, 3)
    assert row.obp == pytest.approx(14 / 24)


def test_pitching_subtracts_in_outs():
    raw = pd.DataFrame([pit(27, 1.1, 0), pit(28, 1.0, 0), pit(None, 5.2, 1, 1)])
    agg, _ = season_pitching(raw, PLAYERS)
    row = agg.iloc[0]
    assert (row.outs, row.er, row.w) == (17, 1, 1)
    assert row.era == pytest.approx(5 / (17 / 3))


def test_equal_or_smaller_summary_is_dropped():
    raw = pd.DataFrame([bat(27, 4, 3, 1, 1), bat(None, 4, 3, 1, 1)])
    assert season_batting(raw, PLAYERS).iloc[0].pa == 4


def test_total_follows_season_final_even_when_sheets_differ():
    raw = pd.DataFrame([bat(27, 9, 7, 3, 2), bat(None, 9, 7, 4, 1)])
    row = season_batting(raw, PLAYERS).iloc[0]
    assert (row.pa, row.hits, row.bb) == (9, 4, 1)


def test_zero_placeholder_summary_is_dropped():
    raw = pd.DataFrame([pit(27, 0.0, 2), pit(None, 0.0, 0)])
    agg, _ = season_pitching(raw, PLAYERS)
    assert agg.iloc[0].er == 2
