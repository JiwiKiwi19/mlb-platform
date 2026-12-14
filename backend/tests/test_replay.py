from __future__ import annotations

import threading
from unittest.mock import MagicMock

import pytest
import requests

from mlb_pipeline import replay
from mlb_pipeline.config import Settings
from mlb_pipeline.mlb_api import parse_schedule
from mlb_pipeline.sink import ALERTS_TABLE, PITCHES_TABLE


class FakeStats:
    def __init__(self, state: str) -> None:
        self.state = state

    def live_feed(self, _game_pk):
        return {"gameData": {"status": {"abstractGameState": self.state}}}


class RecordingPublisher:
    def __init__(self) -> None:
        self.published = []
        self.flushed = False

    def publish(self, event):
        self.published.append(event)

    def flush(self):
        self.flushed = True


def test_as_replay_rewrites_only_the_id_and_differs_per_run(make_pitch):
    pitches = [make_pitch(unique_id="7_0_1"), make_pitch(unique_id="7_0_2")]
    first = replay.as_replay(pitches, "aaaa")
    second = replay.as_replay(pitches, "bbbb")

    assert [p.unique_id for p in first] == ["replay:aaaa:7_0_1", "replay:aaaa:7_0_2"]
    assert not {p.unique_id for p in first} & {p.unique_id for p in second}
    assert first[0].model_dump(exclude={"unique_id"}) == pitches[0].model_dump(exclude={"unique_id"})


def test_as_replay_enforces_the_id_length_limit(make_pitch):
    with pytest.raises(ValueError, match="at most 128"):
        replay.as_replay([make_pitch(unique_id="x" * 120)], "aaaaaaaa")


@pytest.mark.parametrize("state", ["Live", "Preview"])
def test_refuses_games_that_are_not_final(state):
    with pytest.raises(ValueError, match="not Final"):
        replay.load_pitches(FakeStats(state), 7, "TOR")


def test_dry_run_prints_alerts_and_touches_nothing(monkeypatch, make_pitch, capsys):
    speeds = [95.0] * 7 + [92.0] * 3
    pitches = [make_pitch(speed_mph=s) for s in speeds]
    forbidden = MagicMock(side_effect=AssertionError("dry run must not do this"))
    monkeypatch.setattr(replay, "Producer", forbidden)
    monkeypatch.setattr(replay, "create_client", forbidden)
    monkeypatch.setattr(requests, "post", forbidden)
    monkeypatch.setattr(replay, "get_settings", lambda: Settings(_env_file=None))
    monkeypatch.setattr(replay, "configure_logging", lambda *_: None)
    monkeypatch.setattr(replay, "load_pitches", lambda *_: pitches)

    assert replay.main(["--game-pk", "7", "--dry-run"]) == 0

    out = capsys.readouterr().out
    assert "[critical] Fatigue Risk" in out
    assert "10 pitches, 1 alerts (Fatigue Risk: 1)" in out
    forbidden.assert_not_called()


@pytest.mark.parametrize("argv", [["--cleanup", "--dry-run"], [], ["--game-pk", "1", "--cleanup"]])
def test_rejects_ambiguous_arguments(argv):
    with pytest.raises(SystemExit):
        replay.parse_args(argv)


def test_publish_keeps_order_and_flushes(make_pitch):
    pitches = [make_pitch(), make_pitch()]
    publisher = RecordingPublisher()
    assert replay.publish(pitches, publisher, 0, threading.Event()) == 2
    assert publisher.published == pitches
    assert publisher.flushed


def test_publish_stops_on_shutdown(make_pitch):
    stop = threading.Event()
    stop.set()
    publisher = RecordingPublisher()
    assert replay.publish([make_pitch()], publisher, 0, stop) == 0
    assert publisher.published == []
    assert publisher.flushed


def test_cleanup_only_targets_the_replay_prefix_alerts_first():
    client = MagicMock()
    replay.cleanup(client)

    assert [c.args[0] for c in client.table.call_args_list] == [ALERTS_TABLE, PITCHES_TABLE]
    delete = client.table.return_value.delete
    assert delete.return_value.like.call_args_list == [
        (("pitch_unique_id", "replay:%"),),
        (("unique_id", "replay:%"),),
    ]
    # No other filter is applied that could widen the delete.
    assert [name for name, *_ in delete.return_value.mock_calls if "." not in name] == ["like", "like"]


def test_list_games_shows_only_played_finals(capsys):
    def game(pk, detailed, state="Final"):
        return {
            "gamePk": pk,
            "officialDate": f"2026-09-{pk:02d}",
            "status": {"abstractGameState": state, "detailedState": detailed},
            "teams": {
                "home": {"team": {"id": 111, "name": "Boston Red Sox"}},
                "away": {"team": {"id": 141, "name": "Toronto Blue Jays"}},
            },
        }

    games = [game(1, "Final"), game(2, "Postponed"), game(3, "Scheduled", "Preview"), game(4, "Completed Early")]
    client = MagicMock()
    client.season_games.return_value = parse_schedule({"dates": [{"games": games}]})

    replay.list_games(client, 141, 2026)

    rows = capsys.readouterr().out.splitlines()[1:]
    assert [r.split()[-1] for r in rows] == ["4", "1"]
    assert "at Boston Red Sox" in rows[0]
