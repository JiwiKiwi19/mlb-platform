"""Replay a finished game through the real pipeline, e.g. during the off-season.

Pitches are published to Kafka exactly like the producer's, except that each
``unique_id`` becomes ``replay:<run id>:<original>``. The prefix labels alerts
and dashboard rows as a replay and is what ``--cleanup`` deletes by.

    python -m mlb_pipeline.replay --list [--season 2026]
    python -m mlb_pipeline.replay --game-pk N [--dry-run] [--interval 2.0]
    python -m mlb_pipeline.replay --cleanup
"""

from __future__ import annotations

import argparse
import secrets
import sys
import threading
from collections import Counter
from collections.abc import Sequence
from datetime import datetime

from confluent_kafka import Producer
from postgrest.types import CountMethod, ReturnMethod
from supabase import Client, ClientOptions, create_client

from mlb_pipeline.config import Settings, get_settings
from mlb_pipeline.consumer import build_detector, build_spike_detector
from mlb_pipeline.kafka import PitchPublisher, install_shutdown_handler, producer_config
from mlb_pipeline.log import configure_logging, get_logger
from mlb_pipeline.mlb_api import MLB_TIMEZONE, MLBStatsClient, extract_pitches
from mlb_pipeline.notify import headline
from mlb_pipeline.schemas import REPLAY_PREFIX, PitchEvent
from mlb_pipeline.sink import ALERTS_TABLE, PITCHES_TABLE

log = get_logger(__name__)

LIST_LIMIT = 20


def as_replay(pitches: Sequence[PitchEvent], run_id: str) -> list[PitchEvent]:
    """Copies with run-scoped replay IDs, so a re-run isn't deduped against an earlier one."""
    # model_validate (not model_copy) so the unique_id length limit is enforced.
    return [
        PitchEvent.model_validate(p.model_dump() | {"unique_id": f"{REPLAY_PREFIX}{run_id}:{p.unique_id}"})
        for p in pitches
    ]


def load_pitches(client: MLBStatsClient, game_pk: int, team_abbreviation: str) -> list[PitchEvent]:
    feed = client.live_feed(game_pk)
    state = feed.get("gameData", {}).get("status", {}).get("abstractGameState", "Unknown")
    if state != "Final":
        raise ValueError(f"Game {game_pk} is not Final (state: {state}); only finished games can be replayed")
    pitches = extract_pitches(feed, game_pk, team_abbreviation)
    if not pitches:
        raise ValueError(f"Game {game_pk} has no pitches thrown by {team_abbreviation}")
    return pitches


def list_games(client: MLBStatsClient, team_id: int, season: int) -> None:
    final = {
        g.game_pk: g
        for g in client.season_games(team_id, season)
        # Postponed and cancelled games are also reported as "Final".
        if g.abstract_state == "Final" and not g.detailed_state.startswith(("Postponed", "Cancelled"))
    }
    if not final:
        print(f"No finished games found for team {team_id} in {season}; try --season.")
        return
    print(f"{'date':<12}{'opponent':<28}game_pk")
    for game in sorted(final.values(), key=lambda g: g.official_date, reverse=True)[:LIST_LIMIT]:
        opponent = f"at {game.home[1]}" if game.away[0] == team_id else f"vs {game.away[1]}"
        print(f"{game.official_date:<12}{opponent:<28}{game.game_pk}")


def dry_run(pitches: Sequence[PitchEvent], settings: Settings) -> None:
    """Print the alerts a replay would raise, without touching Kafka, Supabase or Discord."""
    detectors = (build_detector(settings), build_spike_detector(settings))
    counts: Counter[str] = Counter()
    for pitch in pitches:
        for detector in detectors:
            if alert := detector.observe(pitch):
                counts[alert.alert_type] += 1
                print(f"inning {pitch.inning}  [{alert.severity}] {alert.alert_type}  {headline(alert)}")
    by_type = ", ".join(f"{name}: {n}" for name, n in sorted(counts.items())) or "none"
    print(f"Dry run: {len(pitches)} pitches, {counts.total()} alerts ({by_type}). Nothing was published.")


def publish(pitches: Sequence[PitchEvent], publisher: PitchPublisher, interval: float, stop: threading.Event) -> int:
    """Publish in order, one every ``interval`` seconds. Returns how many were handed to Kafka."""
    sent = 0
    try:
        for pitch in pitches:
            if stop.is_set():
                break
            publisher.publish(pitch)
            sent += 1
            log.info(
                "pitch_replayed",
                number=sent,
                total=len(pitches),
                unique_id=pitch.unique_id,
                pitcher=pitch.pitcher_full_name,
                pitch_type=pitch.pitch_type,
                speed_mph=pitch.speed_mph,
            )
            stop.wait(interval)
    finally:
        publisher.flush()
    return sent


def cleanup(client: Client) -> tuple[int | None, int | None]:
    """Delete replay rows; returns ``(alerts, pitches)`` deleted.

    The filter is deliberately not a parameter. Alerts go first because
    hand-created tables may lack the cascading foreign key.
    """
    pattern = f"{REPLAY_PREFIX}%"
    options = {"count": CountMethod.exact, "returning": ReturnMethod.minimal}
    alerts = client.table(ALERTS_TABLE).delete(**options).like("pitch_unique_id", pattern).execute()
    pitches = client.table(PITCHES_TABLE).delete(**options).like("unique_id", pattern).execute()
    return alerts.count, pitches.count


def parse_args(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m mlb_pipeline.replay", description="Replay a finished game.")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--game-pk", type=int, help="game to replay")
    action.add_argument("--list", action="store_true", help="list recent finished games")
    action.add_argument("--cleanup", action="store_true", help="delete all replay rows from Supabase")
    parser.add_argument("--season", type=int, help="season for --list (default: this year)")
    parser.add_argument("--interval", type=float, default=2.0, help="seconds between pitches (default: 2.0)")
    parser.add_argument("--dry-run", action="store_true", help="only print the alerts that would be raised")
    args = parser.parse_args(argv)
    if args.dry_run and args.game_pk is None:
        # Otherwise "--cleanup --dry-run" would delete for real.
        parser.error("--dry-run only applies to --game-pk")
    return args


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    settings = get_settings()
    configure_logging(settings.log_level, settings.log_format)

    if args.cleanup:
        url, key = settings.require_supabase()
        options = ClientOptions(postgrest_client_timeout=settings.supabase_timeout_seconds)
        alerts, pitches = cleanup(create_client(url, key, options=options))
        print(f"Deleted replay rows: {alerts} alerts, {pitches} pitches.")
        return 0

    client = MLBStatsClient(settings.mlb_api_base_url, settings.http_timeout_seconds)
    if args.list:
        list_games(client, settings.team_id, args.season or datetime.now(MLB_TIMEZONE).year)
        return 0

    try:
        pitches = load_pitches(client, args.game_pk, settings.team_abbreviation)
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 1
    run_id = secrets.token_hex(4)
    pitches = as_replay(pitches, run_id)

    if args.dry_run:
        dry_run(pitches, settings)
        return 0

    publisher = PitchPublisher(
        Producer(producer_config(settings.kafka_connection(), "mlb-replay")),
        settings.kafka_topic_pitches,
    )
    log.info("replay_started", game_pk=args.game_pk, run_id=run_id, pitches=len(pitches))
    sent = publish(pitches, publisher, args.interval, install_shutdown_handler())
    log.info("replay_stopped", sent=sent, delivered=publisher.delivered, failed=publisher.failed)
    return 0 if publisher.delivered == sent else 1


if __name__ == "__main__":
    sys.exit(main())
