"""Best-effort Discord notifications for new alerts via an incoming webhook.

Failures are logged and swallowed: a notification problem must never affect the
consumer. The webhook URL is a credential and is never logged.
"""

from __future__ import annotations

from collections.abc import Sequence

import requests

from mlb_pipeline.log import get_logger
from mlb_pipeline.schemas import REPLAY_PREFIX, PitchAlert

log = get_logger(__name__)

_COLORS = {"critical": 0xE74C3C, "warning": 0xF1C40F, "info": 0x3498DB}


def headline(alert: PitchAlert) -> str:
    direction = "up" if alert.delta_mph > 0 else "down"
    return (
        f"{alert.pitcher_name}: {alert.pitch_type} {direction} {abs(alert.delta_mph):.1f} mph "
        f"({alert.baseline_mph:.1f} to {alert.recent_mph:.1f})"
    )


class DiscordNotifier:
    def __init__(self, webhook_url: str, site_url: str | None = None, max_posts: int = 5, timeout: float = 5.0) -> None:
        self._webhook_url = webhook_url
        self._site_url = site_url.rstrip("/") if site_url else None
        self._max_posts = max_posts
        self._timeout = timeout

    def notify(self, new_alerts: Sequence[tuple[int, PitchAlert]]) -> None:
        to_post = new_alerts[: self._max_posts]
        if skipped := len(new_alerts) - len(to_post):
            log.warning("discord_posts_skipped", skipped=skipped, cap=self._max_posts)
        for alert_id, alert in to_post:
            if not self._post(alert_id, alert):
                return  # rate limited or unreachable: give up for this batch

    def _embed(self, alert_id: int, alert: PitchAlert) -> dict[str, object]:
        replay = alert.pitch_unique_id.startswith(REPLAY_PREFIX)
        embed: dict[str, object] = {
            "title": f"[Replay] {headline(alert)}" if replay else headline(alert),
            "description": alert.message,
            "color": _COLORS[alert.severity],
            "footer": {"text": "VeloWatch - Replay of a past game" if replay else "VeloWatch"},
        }
        if self._site_url:
            embed["url"] = f"{self._site_url}/alerts/{alert_id}"
        return embed

    def _post(self, alert_id: int, alert: PitchAlert) -> bool:
        payload = {"embeds": [self._embed(alert_id, alert)], "allowed_mentions": {"parse": []}}
        try:
            response = requests.post(self._webhook_url, json=payload, timeout=self._timeout)
        except requests.RequestException as exc:
            # Only the exception type: its text can embed the webhook URL.
            log.warning("discord_post_failed", error=type(exc).__name__)
            return False
        if response.status_code == 429:
            log.warning("discord_rate_limited", retry_after=response.headers.get("Retry-After"))
            return False
        if not response.ok:
            log.warning("discord_post_rejected", status=response.status_code)
            return False
        return True
