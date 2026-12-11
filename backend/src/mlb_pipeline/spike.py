"""Velocity-spike detection.

For each (game, pitcher, pitch type) the detector freezes a baseline from the
first ``baseline_pitches`` of the outing, then flags any single pitch thrown at
or above ``spike_threshold_mph`` over that baseline mean. A cooldown suppresses
repeats while the pitcher keeps throwing hard.

Memory is bounded: each key holds at most the baseline velocities, and the
number of tracked keys is capped with LRU eviction.
"""

from __future__ import annotations

from collections import OrderedDict
from collections.abc import Iterable
from dataclasses import dataclass, field
from statistics import fmean

from mlb_pipeline.schemas import PitchAlert, PitchEvent


@dataclass(frozen=True)
class SpikeConfig:
    baseline_pitches: int = 7
    spike_threshold_mph: float = 3.0
    big_spike_mph: float = 5.0
    cooldown_pitches: int = 10
    max_tracked_keys: int = 1024


@dataclass
class _PitchTypeState:
    baseline: list[float] = field(default_factory=list)
    seen_ids: set[str] = field(default_factory=set)
    cooldown: int = 0


_Key = tuple[int, str, str]


class SpikeDetector:
    def __init__(self, config: SpikeConfig | None = None, team: str | None = None) -> None:
        self.config = config or SpikeConfig()
        self.team = team
        self._states: OrderedDict[_Key, _PitchTypeState] = OrderedDict()

    @property
    def tracked_keys(self) -> int:
        return len(self._states)

    def prime(self, events: Iterable[PitchEvent]) -> None:
        """Rebuild state from history (e.g. after a restart) without emitting alerts."""
        for event in events:
            self._update(event)

    def observe(self, event: PitchEvent) -> PitchAlert | None:
        state = self._update(event)
        if state is None or event.speed_mph is None:
            return None

        baseline_mph = fmean(state.baseline)
        delta = event.speed_mph - baseline_mph

        if state.cooldown > 0 or delta < self.config.spike_threshold_mph:
            return None

        state.cooldown = self.config.cooldown_pitches
        severity = "warning" if delta >= self.config.big_spike_mph else "info"
        return PitchAlert(
            unique_id=f"spike:{event.unique_id}",
            pitch_unique_id=event.unique_id,
            game_id=event.game_id,
            pitcher_id=event.pitcher_id,
            pitcher_name=event.pitcher_full_name,
            team=event.pitcher_team,
            pitch_type=event.pitch_type,
            alert_type="Velocity Spike",
            severity=severity,
            message=(
                f"{event.pitch_type} hit {event.speed_mph:.1f} mph, {delta:.1f} mph above baseline ({baseline_mph:.1f})"
            ),
            baseline_mph=round(baseline_mph, 2),
            recent_mph=round(event.speed_mph, 2),
            delta_mph=round(delta, 2),
        )

    def _update(self, event: PitchEvent) -> _PitchTypeState | None:
        """Record the pitch; returns the state only when the baseline is frozen and ready."""
        if event.speed_mph is None:
            return None
        if self.team is not None and event.pitcher_team != self.team:
            return None

        state = self._state_for((event.game_id, event.pitcher_id, event.pitch_type))
        if event.unique_id in state.seen_ids:
            return None  # replayed message; don't double-count
        state.seen_ids.add(event.unique_id)

        if state.cooldown > 0:
            state.cooldown -= 1

        if len(state.baseline) < self.config.baseline_pitches:
            state.baseline.append(event.speed_mph)
            return None

        return state

    def _state_for(self, key: _Key) -> _PitchTypeState:
        state = self._states.get(key)
        if state is None:
            state = _PitchTypeState()
            self._states[key] = state
            while len(self._states) > self.config.max_tracked_keys:
                self._states.popitem(last=False)
        else:
            self._states.move_to_end(key)
        return state
