#!/usr/bin/env python3
"""
scripts/analytics_report.py -- figures and numbers for the
"Analytics&Logging" report.

Pulls REAL data from:
  * Google Analytics 4 (GA4 Data API): client-side (react-ga4 / gtag) and
    server-side (Measurement Protocol) events
  * Google Cloud Logging: the "fitted-api-requests" log written by
    backend/services/loggingService.js (source = frontend | backend)

and writes, into --out (default report_assets/):
  metric1_users_sessions.png   Daily active users and sessions
  metric2_feature_funnel.png   Users reaching each step of the Fitted funnel
  metric3_api_calls.png        Gemini / external API calls per day + latency
  logging_by_source.png        Cloud Logging entries: frontend vs backend, by API
  summary.json                 every number the charts show (for the write-up)
  log_samples.json             a few real log entries (frontend + backend)

Setup (once, on your Mac):
  pip3 install google-analytics-data google-cloud-logging matplotlib
  gcloud auth application-default login \\
    --scopes=https://www.googleapis.com/auth/analytics.readonly,https://www.googleapis.com/auth/cloud-platform

Run:
  python3 scripts/analytics_report.py --property 123456789 --project fitted-project2 --days 14

--property is the numeric GA4 *property* ID (GA4 > Admin > Property
details), not the G-XXXX measurement ID.

--sample draws the same charts from made-up numbers, stamped
"SAMPLE DATA", only to preview the layout. Never put those in the report.
"""
import argparse
import json
import os
import random
import statistics
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

# The Fitted user journey, as GA4 event names. react-ga4's
# event({category, action, label}) is sent with event name = action.
FUNNEL = [
    ("page_view", "Visited the site"),
    ("Signed In", "Signed in"),
    ("Imported Google Photos", "Imported Google Photos"),
    ("Called Gemini API", "Used a Gemini feature"),
    ("Saved Look", "Saved a look"),
    ("Favorited Product", "Saved an item"),
]
SERVER_EVENTS = ["gemini_api_call", "external_api_call"]
LOG_NAME = "fitted-api-requests"

# Fitted palette (matches the site)
INK, MUTED, ACCENT, ACCENT2, GRID = "#242424", "#74716B", "#A8957D", "#5E7A6B", "#DDDAD3"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": GRID, "axes.labelcolor": INK,
    "xtick.color": MUTED, "ytick.color": MUTED, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True,
})


# --------------------------------------------------------------------------
# Data collection
# --------------------------------------------------------------------------
def ga4_report(client, property_id, dimensions, metrics, start, end, dim_filter=None):
    from google.analytics.data_v1beta.types import DateRange, Dimension, Metric, RunReportRequest

    request = RunReportRequest(
        property=f"properties/{property_id}",
        dimensions=[Dimension(name=d) for d in dimensions],
        metrics=[Metric(name=m) for m in metrics],
        date_ranges=[DateRange(start_date=start.isoformat(), end_date=end.isoformat())],
        dimension_filter=dim_filter,
        limit=10000,
    )
    rows = []
    for row in client.run_report(request).rows:
        rows.append({
            **{d: v.value for d, v in zip(dimensions, row.dimension_values)},
            **{m: float(v.value) for m, v in zip(metrics, row.metric_values)},
        })
    return rows


def collect_real(property_id, project, days, skip_ga4=False):
    from google.cloud import logging as cloud_logging

    end = date.today()
    start = end - timedelta(days=days - 1)
    daily, by_event, by_event_day, devices = [], [], [], []
    # --skip-ga4: Google blocks the gcloud login for the Analytics scope on some
    # (school) accounts, so the GA4 numbers can be taken from the GA4 web UI instead.
    if not skip_ga4:
        from google.analytics.data_v1beta import BetaAnalyticsDataClient
        ga = BetaAnalyticsDataClient()
        daily = ga4_report(ga, property_id, ["date"], ["activeUsers", "sessions", "screenPageViews", "averageSessionDuration"], start, end)
        by_event = ga4_report(ga, property_id, ["eventName"], ["eventCount", "totalUsers"], start, end)
        by_event_day = ga4_report(ga, property_id, ["date", "eventName"], ["eventCount"], start, end)
        devices = ga4_report(ga, property_id, ["deviceCategory"], ["activeUsers"], start, end)

    # Cloud Logging: every entry in our log within the window.
    lc = cloud_logging.Client(project=project)
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    log_filter = f'logName="projects/{project}/logs/{LOG_NAME}" AND timestamp>="{since}"'
    entries = []
    for e in lc.list_entries(filter_=log_filter, order_by=cloud_logging.DESCENDING, page_size=1000, max_results=5000):
        payload = e.payload if isinstance(e.payload, dict) else {"message": str(e.payload)}
        entries.append({
            "timestamp": e.timestamp.isoformat() if e.timestamp else None,
            "severity": e.severity,
            **payload,
        })
    return {"start": start.isoformat(), "end": end.isoformat(), "daily": daily, "by_event": by_event,
            "by_event_day": by_event_day, "devices": devices, "log_entries": entries, "sample": False}


def collect_sample(days):
    """Made-up numbers with a plausible shape -- layout preview ONLY."""
    random.seed(7)
    end = date.today()
    start = end - timedelta(days=days - 1)
    daily, by_event_day = [], []
    for i in range(days):
        d = (start + timedelta(days=i)).strftime("%Y%m%d")
        users = max(1, int(4 + 10 * (i / days) + random.randint(-2, 3)))
        daily.append({"date": d, "activeUsers": users, "sessions": users * 1.4, "screenPageViews": users * 5, "averageSessionDuration": 150 + random.randint(-40, 60)})
        by_event_day.append({"date": d, "eventName": "gemini_api_call", "eventCount": users * 3})
        by_event_day.append({"date": d, "eventName": "external_api_call", "eventCount": users})
    counts = [60, 34, 18, 22, 9, 14]
    by_event = [{"eventName": n, "eventCount": c * 2, "totalUsers": c} for (n, _), c in zip(FUNNEL, counts)]
    labels = ["PhotoAnalysis", "VoiceParsing", "StyleAnalyst", "LookBuilder", "ColorCritic", "Presenter"]
    entries = []
    for _ in range(300):
        lab = random.choice(labels)
        entries.append({"source": "backend", "api": "gemini", "event": lab, "severity": "INFO",
                        "detail": {"durationMs": int(random.lognormvariate(8, 0.4)), "status": "success"}})
    for _ in range(60):
        entries.append({"source": "frontend", "api": "frontend", "event": random.choice(["sign_in_succeeded", "photo_uploaded", "looks_generated"]), "severity": "INFO", "detail": {}})
    return {"start": start.isoformat(), "end": end.isoformat(), "daily": daily, "by_event": by_event,
            "by_event_day": by_event_day, "devices": [{"deviceCategory": "desktop", "activeUsers": 30}, {"deviceCategory": "mobile", "activeUsers": 22}],
            "log_entries": entries, "sample": True}


# --------------------------------------------------------------------------
# Charts
# --------------------------------------------------------------------------
def stamp(fig, data):
    if data["sample"]:
        fig.text(0.5, 0.5, "SAMPLE DATA", fontsize=46, color="#C0392B", alpha=0.18, ha="center", va="center", rotation=25)


def fmt_day(yyyymmdd):
    return datetime.strptime(yyyymmdd, "%Y%m%d").date()


def metric1(data, out):
    rows = sorted(data["daily"], key=lambda r: r["date"])
    days = [fmt_day(r["date"]) for r in rows]
    users = [r["activeUsers"] for r in rows]
    sessions = [r["sessions"] for r in rows]
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.plot(days, users, marker="o", color=INK, label="Active users (count)")
    ax.plot(days, sessions, marker="s", color=ACCENT, label="Sessions (count)")
    ax.set_title(f"Figure 1. Daily active users and sessions, {data['start']} to {data['end']}", loc="left", fontsize=11)
    ax.set_xlabel("Date (UTC)")
    ax.set_ylabel("Count per day")
    ax.set_ylim(bottom=0)
    ax.legend(frameon=False)
    fig.autofmt_xdate()
    stamp(fig, data)
    fig.tight_layout()
    fig.savefig(os.path.join(out, "metric1_users_sessions.png"), dpi=200)
    plt.close(fig)
    total_sessions = sum(sessions)
    return {
        "days": len(rows),
        "total_active_user_days": sum(users),
        "total_sessions": total_sessions,
        "mean_users_per_day": round(statistics.mean(users), 2) if users else 0,
        "peak_day": days[users.index(max(users))].isoformat() if users else None,
        "peak_users": max(users) if users else 0,
        "mean_session_duration_s": round(statistics.mean([r["averageSessionDuration"] for r in rows]), 1) if rows else 0,
        "pages_per_session": round(sum(r["screenPageViews"] for r in rows) / total_sessions, 2) if total_sessions else 0,
        "devices": {d["deviceCategory"]: d["activeUsers"] for d in data["devices"]},
    }


def metric2(data, out):
    users_by_event = {r["eventName"]: r["totalUsers"] for r in data["by_event"]}
    steps = [(label, users_by_event.get(name, 0)) for name, label in FUNNEL]
    top = steps[0][1] or 1
    fig, ax = plt.subplots(figsize=(8, 4))
    labels = [s[0] for s in steps][::-1]
    values = [s[1] for s in steps][::-1]
    bars = ax.barh(labels, values, color=[ACCENT] * (len(values) - 1) + [INK])
    for bar, v in zip(bars, values):
        ax.text(bar.get_width() + top * 0.01, bar.get_y() + bar.get_height() / 2, f"{int(v)} ({v / top:.0%})", va="center", fontsize=9, color=INK)
    ax.set_title("Figure 2. Users reaching each step of the Fitted journey", loc="left", fontsize=11)
    ax.set_xlabel("Unique users (count); % of site visitors in brackets")
    ax.grid(axis="y", visible=False)
    ax.set_xlim(0, top * 1.2)
    stamp(fig, data)
    fig.tight_layout()
    fig.savefig(os.path.join(out, "metric2_feature_funnel.png"), dpi=200)
    plt.close(fig)
    conversions = {}
    for (a, va), (b, vb) in zip(steps, steps[1:]):
        conversions[f"{a} -> {b}"] = round(vb / va, 3) if va else None
    return {"steps": dict(steps), "step_to_step_rate": conversions, "all_event_counts": {r["eventName"]: r["eventCount"] for r in data["by_event"]}}


def metric3(data, out):
    per_day = defaultdict(lambda: defaultdict(float))
    for r in data["by_event_day"]:
        if r["eventName"] in SERVER_EVENTS:
            per_day[r["date"]][r["eventName"]] += r["eventCount"]
    source_label = "GA4"
    if not per_day:
        # No GA4 data (--skip-ga4): count the same calls from Cloud Logging instead.
        source_label = "Cloud Logging"
        for e in data["log_entries"]:
            if e.get("source") != "backend" or not e.get("timestamp"):
                continue
            day = e["timestamp"][:10].replace("-", "")
            name = "gemini_api_call" if e.get("api") == "gemini" else "external_api_call"
            per_day[day][name] += 1
    days = sorted(per_day)
    gemini = [per_day[d]["gemini_api_call"] for d in days]
    external = [per_day[d]["external_api_call"] for d in days]

    durations = defaultdict(list)
    errors, totals = Counter(), Counter()
    for e in data["log_entries"]:
        if e.get("source") != "backend":
            continue
        key = f"{e.get('api')}: {e.get('event')}"
        totals[key] += 1
        if e.get("error") or str(e.get("severity")) == "ERROR":
            errors[key] += 1
        ms = (e.get("detail") or {}).get("durationMs")
        if isinstance(ms, (int, float)):
            durations[key].append(ms / 1000)

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.2), gridspec_kw={"width_ratios": [1.1, 1]})
    x = [fmt_day(d).strftime("%b %d") for d in days]  # text labels: one bar per day, no time axis
    ax1.bar(x, gemini, color=ACCENT, label="Gemini API calls")
    ax1.bar(x, external, bottom=gemini, color=ACCENT2, label="Other APIs (Photos, Shopping, Vertex)")
    ax1.set_title(f"Figure 3a. Server-side API calls per day ({source_label})", loc="left", fontsize=11)
    ax1.set_xlabel("Date (UTC)")
    ax1.set_ylabel("Calls per day (count)")
    ax1.set_ylim(0, max([g + e for g, e in zip(gemini, external)] or [1]) * 1.3)
    ax1.legend(frameon=False, fontsize=8, loc="upper left")
    for label in ax1.get_xticklabels():
        label.set_rotation(40)
        label.set_ha("right")

    keys = sorted(durations, key=lambda k: statistics.median(durations[k]), reverse=True)[:8]
    if keys:
        ax2.boxplot([durations[k] for k in keys], orientation="horizontal", patch_artist=True,
                    boxprops={"facecolor": "#EFEEE9", "color": MUTED}, medianprops={"color": INK})
        ax2.set_yticks(range(1, len(keys) + 1), [k.replace("gemini: ", "") for k in keys])
    ax2.set_title("Figure 3b. Latency per call type (Cloud Logging)", loc="left", fontsize=11)
    ax2.set_xlabel("Response time (s)")
    ax2.grid(axis="y", visible=False)
    stamp(fig, data)
    fig.tight_layout()
    fig.savefig(os.path.join(out, "metric3_api_calls.png"), dpi=200)
    plt.close(fig)

    def pct(values, p):
        values = sorted(values)
        return round(values[min(len(values) - 1, int(p * len(values)))], 2)

    return {
        "calls_source": source_label,
        "calls_per_day": {d: {"gemini": per_day[d]["gemini_api_call"], "other": per_day[d]["external_api_call"]} for d in days},
        "gemini_calls": sum(gemini),
        "external_calls": sum(external),
        "latency_s": {k: {"n": len(v), "median": round(statistics.median(v), 2), "p90": pct(v, 0.9)} for k, v in durations.items()},
        "error_rate": {k: round(errors[k] / totals[k], 3) for k in totals},
    }


def logging_chart(data, out):
    counts = Counter((e.get("source", "other"), e.get("api", "plain-text entry")) for e in data["log_entries"])
    labels = [f"{s} / {a}" for (s, a) in counts]
    values = list(counts.values())
    fig, ax = plt.subplots(figsize=(7, 3.2))
    order = sorted(range(len(values)), key=lambda i: values[i])
    ax.barh([labels[i] for i in order], [values[i] for i in order], color=ACCENT)
    ax.set_title("Figure 4. Cloud Logging entries by source / API", loc="left", fontsize=11)
    ax.set_xlabel("Log entries (count)")
    ax.grid(axis="y", visible=False)
    stamp(fig, data)
    fig.tight_layout()
    fig.savefig(os.path.join(out, "logging_by_source.png"), dpi=200)
    plt.close(fig)
    sev = Counter(str(e.get("severity")) for e in data["log_entries"])
    frontend_events = Counter(e.get("event") for e in data["log_entries"] if e.get("source") == "frontend")
    errors = Counter(f"{e.get('source')}/{e.get('api')}: {e.get('event')} -- {str(e.get('error'))[:90]}"
                     for e in data["log_entries"] if e.get("error") or str(e.get("severity")) == "ERROR")
    per_day = Counter((e.get("timestamp") or "")[:10] for e in data["log_entries"])
    return {"entries": len(data["log_entries"]), "by_source_api": {k: v for k, v in zip(labels, values)},
            "by_severity": dict(sev), "entries_per_day": dict(sorted(per_day.items())),
            "frontend_events": dict(frontend_events.most_common()), "errors": dict(errors.most_common(25))}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--property", help="numeric GA4 property ID")
    parser.add_argument("--project", default="fitted-project2")
    parser.add_argument("--days", type=int, default=14)
    parser.add_argument("--out", default="report_assets")
    parser.add_argument("--sample", action="store_true", help="made-up data, layout preview only")
    parser.add_argument("--skip-ga4", action="store_true", help="Cloud Logging only (use when the Analytics login is blocked)")
    args = parser.parse_args()

    if not args.sample and not args.property and not args.skip_ga4:
        parser.error("--property is required (or use --sample for a layout preview)")
    os.makedirs(args.out, exist_ok=True)
    data = collect_sample(args.days) if args.sample else collect_real(args.property, args.project, args.days, args.skip_ga4)

    summary = {
        "window": {"start": data["start"], "end": data["end"]},
        "SAMPLE_DATA_NOT_REAL": data["sample"],
    }
    if args.skip_ga4:
        summary["GA4_SKIPPED"] = "GA4 numbers come from the GA4 web UI screenshots"
    else:
        summary["metric1_users_sessions"] = metric1(data, args.out)
        summary["metric2_feature_funnel"] = metric2(data, args.out)
    summary["metric3_api_calls"] = metric3(data, args.out)
    summary["logging"] = logging_chart(data, args.out)
    with open(os.path.join(args.out, "summary.json"), "w") as f:
        json.dump(summary, f, indent=2, default=str)
    samples = [e for e in data["log_entries"] if e.get("source") == "frontend"][:3] + \
              [e for e in data["log_entries"] if e.get("source") == "backend"][:5]
    with open(os.path.join(args.out, "log_entries.json"), "w") as f:
        json.dump(data["log_entries"], f, indent=1, default=str)
    with open(os.path.join(args.out, "log_samples.json"), "w") as f:
        json.dump(samples, f, indent=2, default=str)
    print(f"Wrote charts and summary.json to {args.out}/" + ("  (SAMPLE DATA -- preview only)" if data["sample"] else ""))


if __name__ == "__main__":
    main()
