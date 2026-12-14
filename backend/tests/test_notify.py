from __future__ import annotations

from unittest.mock import MagicMock

import pytest
import requests
import structlog

from mlb_pipeline.log import configure_logging
from mlb_pipeline.notify import DiscordNotifier, headline
from mlb_pipeline.schemas import PitchAlert
from mlb_pipeline.sink import ALERTS_TABLE, SupabaseSink

WEBHOOK = "https://discord.com/api/webhooks/123/SECRET-TOKEN"


def make_alert(unique_id: str = "fatigue:p1", severity: str = "warning") -> PitchAlert:
    return PitchAlert(
        unique_id=unique_id,
        pitch_unique_id="p1",
        game_id=1,
        pitcher_id="100",
        pitcher_name="Kevin Gausman",
        team="TOR",
        pitch_type="Four-Seam Fastball",
        alert_type="Fatigue Risk",
        severity=severity,
        message="Four-Seam Fastball velo down 1.8 mph (95.0 → 93.2)",
        baseline_mph=95.0,
        recent_mph=93.2,
        delta_mph=-1.8,
    )


@pytest.fixture
def post(monkeypatch) -> MagicMock:
    mock = MagicMock(return_value=MagicMock(status_code=204, ok=True))
    monkeypatch.setattr(requests, "post", mock)
    return mock


def test_payload_shape_and_link(post):
    DiscordNotifier(WEBHOOK, "https://site.example/").notify([(42, make_alert(severity="critical"))])

    (url,), kwargs = post.call_args
    assert url == WEBHOOK
    assert kwargs["timeout"] == 5.0
    payload = kwargs["json"]
    assert payload["allowed_mentions"] == {"parse": []}
    (embed,) = payload["embeds"]
    assert embed["title"] == "Kevin Gausman: Four-Seam Fastball down 1.8 mph (95.0 to 93.2)"
    assert embed["description"] == "Four-Seam Fastball velo down 1.8 mph (95.0 → 93.2)"
    assert embed["url"] == "https://site.example/alerts/42"
    assert embed["footer"] == {"text": "VeloWatch"}
    assert embed["color"] == 0xE74C3C


def test_spike_headline_reads_up():
    alert = make_alert().model_copy(
        update={"alert_type": "Velocity Spike", "baseline_mph": 95.0, "recent_mph": 98.4, "delta_mph": 3.4}
    )
    assert headline(alert) == "Kevin Gausman: Four-Seam Fastball up 3.4 mph (95.0 to 98.4)"


def test_no_link_without_site_url(post):
    DiscordNotifier(WEBHOOK).notify([(42, make_alert())])
    assert "url" not in post.call_args.kwargs["json"]["embeds"][0]


@pytest.mark.parametrize(("severity", "color"), [("critical", 0xE74C3C), ("warning", 0xF1C40F), ("info", 0x3498DB)])
def test_severity_colors(post, severity, color):
    DiscordNotifier(WEBHOOK).notify([(1, make_alert(severity=severity))])
    assert post.call_args.kwargs["json"]["embeds"][0]["color"] == color


def test_cap_per_batch(post):
    alerts = [(i, make_alert(f"a{i}")) for i in range(8)]
    DiscordNotifier(WEBHOOK, max_posts=3).notify(alerts)
    assert post.call_count == 3


def test_rate_limit_gives_up_without_retry(post):
    post.return_value = MagicMock(status_code=429, ok=False, headers={"Retry-After": "2"})
    DiscordNotifier(WEBHOOK).notify([(1, make_alert("a")), (2, make_alert("b"))])
    assert post.call_count == 1


def test_connection_error_swallowed_and_url_not_logged(post, capsys):
    structlog.reset_defaults()
    configure_logging("INFO", "json")
    post.side_effect = requests.ConnectionError(f"failed to reach {WEBHOOK}")

    DiscordNotifier(WEBHOOK).notify([(1, make_alert())])

    out = capsys.readouterr().out
    assert "discord_post_failed" in out
    assert "SECRET-TOKEN" not in out
    structlog.reset_defaults()


class FakeQuery:
    def __init__(self, client: FakeClient) -> None:
        self.client = client
        self.op = ""
        self.payload = None

    def select(self, *_):
        self.op = "select"
        return self

    def in_(self, _col, values):
        self.payload = values
        return self

    def upsert(self, rows, **_):
        self.op = "upsert"
        self.payload = rows
        return self

    def execute(self):
        if self.op == "upsert":
            for row in self.payload:
                if row["unique_id"] not in self.client.rows:
                    self.client.rows[row["unique_id"]] = max(self.client.rows.values(), default=0) + 1
            return MagicMock(data=[])
        return MagicMock(
            data=[{"id": self.client.rows[u], "unique_id": u} for u in self.payload if u in self.client.rows]
        )


class FakeClient:
    def __init__(self, rows: dict[str, int]) -> None:
        self.rows = rows

    def table(self, name):
        assert name == ALERTS_TABLE
        return FakeQuery(self)


def make_sink(rows: dict[str, int]) -> SupabaseSink:
    sink = SupabaseSink.__new__(SupabaseSink)
    sink._client = FakeClient(rows)
    sink._attempts = 1
    return sink


def test_sink_returns_only_new_alerts_with_ids():
    sink = make_sink({"old": 7})
    old, new = make_alert("old"), make_alert("new")

    result = sink.upsert_alerts([old, new])

    assert result == [(8, new)]
    assert sink.upsert_alerts([old, new]) == []  # redelivery posts nothing
    assert sink.upsert_alerts([]) == []


def test_replay_alerts_are_labelled(post):
    alert = make_alert().model_copy(update={"pitch_unique_id": "replay:ab12:1_0_1"})
    DiscordNotifier(WEBHOOK).notify([(1, alert), (2, make_alert("live"))])

    replayed, live = (c.kwargs["json"]["embeds"][0] for c in post.call_args_list)
    assert replayed["title"] == f"[Replay] {headline(alert)}"
    assert replayed["footer"] == {"text": "VeloWatch - Replay of a past game"}
    assert live["footer"] == {"text": "VeloWatch"}
    assert not live["title"].startswith("[Replay]")
