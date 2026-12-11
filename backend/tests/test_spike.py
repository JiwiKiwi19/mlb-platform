from __future__ import annotations

import pytest

from mlb_pipeline.spike import SpikeConfig, SpikeDetector

BASELINE = [95.0, 95.2, 94.8, 95.1, 94.9, 95.0, 95.0]  # mean 95.0


def feed(detector, make_pitch, speeds, **kw):
    return [detector.observe(make_pitch(speed_mph=s, **kw)) for s in speeds]


def test_no_alert_while_baseline_is_filling(make_pitch):
    detector = SpikeDetector()
    assert feed(detector, make_pitch, [99.0] * 7) == [None] * 7


def test_spike_raises_info_alert(make_pitch):
    detector = SpikeDetector()
    results = feed(detector, make_pitch, [*BASELINE, 98.4])

    assert results[:-1] == [None] * 7
    alert = results[-1]
    assert alert is not None
    assert alert.alert_type == "Velocity Spike"
    assert alert.severity == "info"
    assert alert.baseline_mph == pytest.approx(95.0)
    assert alert.recent_mph == pytest.approx(98.4)
    assert alert.delta_mph == pytest.approx(3.4)
    assert alert.message == "Four-Seam Fastball hit 98.4 mph, 3.4 mph above baseline (95.0)"


def test_big_spike_is_warning(make_pitch):
    detector = SpikeDetector()
    alert = feed(detector, make_pitch, [*BASELINE, 100.2])[-1]
    assert alert is not None and alert.severity == "warning"


def test_below_threshold_does_not_alert(make_pitch):
    detector = SpikeDetector()
    assert not any(feed(detector, make_pitch, [*BASELINE, 97.9, 94.0]))


def test_threshold_is_inclusive(make_pitch):
    detector = SpikeDetector()
    assert feed(detector, make_pitch, [*BASELINE, 98.0])[-1] is not None


def test_cooldown_suppresses_repeat_alerts_then_rearms(make_pitch):
    detector = SpikeDetector(SpikeConfig(cooldown_pitches=3))
    results = feed(detector, make_pitch, [*BASELINE] + [99.0] * 6)
    fired = [i for i, r in enumerate(results) if r is not None]
    assert fired == [7, 10]


def test_baseline_is_frozen_after_warmup(make_pitch):
    detector = SpikeDetector(SpikeConfig(cooldown_pitches=0))
    feed(detector, make_pitch, BASELINE)
    first, second = feed(detector, make_pitch, [99.0, 99.0])
    assert first is not None and second is not None
    assert second.baseline_mph == pytest.approx(95.0)


def test_alert_id_is_deterministic_per_triggering_pitch(make_pitch):
    detector = SpikeDetector()
    feed(detector, make_pitch, BASELINE)
    alert = detector.observe(make_pitch(unique_id="trigger", speed_mph=99.0))
    assert alert is not None
    assert alert.unique_id == "spike:trigger"
    assert alert.pitch_unique_id == "trigger"


def test_replayed_pitch_is_ignored(make_pitch):
    detector = SpikeDetector()
    pitches = [make_pitch(speed_mph=s) for s in BASELINE]
    for p in pitches:
        detector.observe(p)
    # A replayed baseline pitch must not be re-evaluated as a spike.
    assert detector.observe(pitches[0].model_copy(update={"speed_mph": 100.0})) is None
    spike = make_pitch(speed_mph=99.0)
    assert detector.observe(spike) is not None
    assert detector.observe(spike) is None


def test_pitch_types_are_tracked_independently(make_pitch):
    detector = SpikeDetector()
    feed(detector, make_pitch, BASELINE, pitch_type="Four-Seam Fastball")
    assert not any(feed(detector, make_pitch, [85.0] * 10, pitch_type="Slider"))


def test_other_teams_are_ignored_when_team_is_set(make_pitch):
    detector = SpikeDetector(team="TOR")
    assert not any(feed(detector, make_pitch, [*BASELINE, 100.0], pitcher_team="NYY"))
    assert detector.tracked_keys == 0


def test_pitches_without_speed_are_skipped(make_pitch):
    detector = SpikeDetector()
    feed(detector, make_pitch, BASELINE)
    assert detector.observe(make_pitch(speed_mph=None)) is None


def test_tracked_keys_are_bounded(make_pitch):
    detector = SpikeDetector(SpikeConfig(max_tracked_keys=5))
    for pitcher in range(20):
        detector.observe(make_pitch(pitcher_id=str(pitcher)))
    assert detector.tracked_keys == 5


def test_prime_restores_state_without_emitting(make_pitch):
    detector = SpikeDetector()
    detector.prime([make_pitch(speed_mph=s) for s in [*BASELINE, 99.0]])
    alert = detector.observe(make_pitch(speed_mph=99.0))
    assert alert is not None
