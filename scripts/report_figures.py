"""Builds Figures 1, 2, 3 and 5 of docs/analytics-report from log_entries.json plus the GA4 web-report numbers.

Usage: python3 scripts/report_figures.py <folder with log_entries.json> <output folder>
"""
import json, statistics, collections, sys
from datetime import datetime, timedelta, timezone
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt

SRC, OUT = sys.argv[1], sys.argv[2]
INK, MUTED, ACCENT, ACCENT2, GRID = "#242424", "#74716B", "#A8957D", "#5E7A6B", "#DDDAD3"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": GRID,
    "xtick.color": MUTED, "ytick.color": MUTED, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True})
E = json.load(open(f"{SRC}/log_entries.json"))

def labels_on(ax, bars, vals, fmt="{:.0f}"):
    for b, v in zip(bars, vals):
        ax.text(b.get_width() + max(vals) * 0.01, b.get_y() + b.get_height() / 2, fmt.format(v), va="center", fontsize=9, color=INK)

# Figure 1: GA4 (Nov 3 - Nov 30 2026, from the GA4 web UI)
pages = [("Virtual Fitting Room", 354, 20), ("Inspiration", 88, 11), ("Login", 68, 14), ("Agent Architecture", 63, 12),
         ("Home", 57, 16), ("About", 31, 9), ("Contact", 9, 7)]
fig, (a1, a2) = plt.subplots(1, 2, figsize=(11, 4), gridspec_kw={"width_ratios": [1.35, 1]})
names = [p[0] for p in pages][::-1]
b = a1.barh(names, [p[1] for p in pages][::-1], color=ACCENT)
labels_on(a1, b, [p[1] for p in pages][::-1])
for i, p in enumerate(pages[::-1]):
    a1.text(-6, i - 0.36, f"{p[2]} users", fontsize=7, color=MUTED, ha="right")
a1.set_title("Figure 1a. Page views by page (GA4)", loc="left", fontsize=11)
a1.set_xlabel("Views (count)"); a1.grid(axis="y", visible=False); a1.set_xlim(0, 410)
groups = [("Desktop (web)", 15), ("Mobile (web)", 9), ("Macintosh", 10), ("iOS", 7), ("Windows", 5), ("Android", 2)]
lab = [g[0] for g in groups][::-1]; val = [g[1] for g in groups][::-1]
cols = [ACCENT2 if g[0] in ("Desktop (web)", "Mobile (web)") else ACCENT for g in groups][::-1]
b = a2.barh(lab, val, color=cols)
for bar, v in zip(b, val):
    if v: a2.text(v + 0.2, bar.get_y() + bar.get_height() / 2, str(v), va="center", fontsize=9, color=INK)
a2.set_title("Figure 1b. Users by device / OS (GA4)", loc="left", fontsize=11)
a2.set_xlabel("Active users (count)"); a2.grid(axis="y", visible=False); a2.set_xlim(0, 18)
fig.tight_layout(); fig.savefig(f"{OUT}/metric1_users_sessions.png", dpi=200); plt.close(fig)

# Figure 2: journey (GA4 users at the top, Cloud Logging counts below)
first_ts = min(e["timestamp"] for e in E if e.get("timestamp"))
uids = {e["detail"]["uid"] for e in E if e.get("event") == "sign_in_succeeded"}
cnt = collections.Counter(e.get("event") for e in E if not e.get("error"))
steps = [("Visited the site (users, GA4)", 24),
         ("Signed in with Google (accounts, Logging)", len(uids)),
         ("Opened the Google Photos picker (sessions)", cnt["CreateSession"]),
         ("Photos analyzed by Gemini (calls)", cnt["PhotoAnalysis"]),
         ("Started a LookBuilder run (runs)", cnt["StyleAnalyst"]),
         ("Got finished looks back (runs)", cnt["looks_generated"]),
         ("Virtual try-on images made (calls)", cnt["virtual_try_on"])]
fig, ax = plt.subplots(figsize=(9, 3.8))
lab = [s[0] for s in steps][::-1]; val = [s[1] for s in steps][::-1]
b = ax.barh(lab, val, color=[ACCENT2] + [ACCENT] * 6)
labels_on(ax, b, val)
ax.set_title("Figure 2. How far people got in the Fitted journey", loc="left", fontsize=11)
ax.set_xlabel("Count (unit in brackets on each row)"); ax.grid(axis="y", visible=False); ax.set_xlim(0, 28)
fig.tight_layout(); fig.savefig(f"{OUT}/metric2_feature_funnel.png", dpi=200); plt.close(fig)

# Figure 3: calls per hour (Pacific) and latency per call type
PT = timezone(timedelta(hours=-8))
per_hour = collections.defaultdict(lambda: [0, 0])
dur = collections.defaultdict(list)
for e in E:
    if e.get("source") != "backend": continue
    t = datetime.fromisoformat(e["timestamp"]).astimezone(PT).replace(minute=0, second=0, microsecond=0)
    per_hour[t][0 if e.get("api") == "gemini" else 1] += 1
    ms = (e.get("detail") or {}).get("durationMs")
    if isinstance(ms, (int, float)) and not e.get("error"):
        key = e["event"] if e["api"] == "gemini" else f"{e['api']}: {e['event']}"
        dur[key].append(ms / 1000)
start, end = min(per_hour), max(per_hour)
hours = []; t = start
while t <= end: hours.append(t); t += timedelta(hours=1)
g = [per_hour[h][0] for h in hours]; o = [per_hour[h][1] for h in hours]
fig, (a1, a2) = plt.subplots(1, 2, figsize=(11.5, 4.4), gridspec_kw={"width_ratios": [1.25, 1]})
x = range(len(hours))
a1.bar(x, g, color=ACCENT, label="Gemini API calls", width=0.85)
a1.bar(x, o, bottom=g, color=ACCENT2, label="Other APIs (Photos, Shopping, Vertex)", width=0.85)
ticks = [0] + [i for i, h in enumerate(hours) if h.hour % 6 == 0 and i > 2]
a1.set_xticks(ticks, [hours[i].strftime("%b %d\n%-I %p") for i in ticks], fontsize=8)
a1.set_title("Figure 3a. Server-side API calls per hour (Cloud Logging)", loc="left", fontsize=11)
a1.set_xlabel("Hour (Pacific time)"); a1.set_ylabel("Calls per hour (count)")
a1.set_ylim(0, max(a + b for a, b in zip(g, o)) * 1.25); a1.legend(frameon=False, fontsize=8, loc="upper left")
keys = [k for k in dur if len(dur[k]) >= 7]
keys = sorted(keys, key=lambda k: statistics.median(dur[k]))
a2.boxplot([dur[k] for k in keys], orientation="horizontal", patch_artist=True, widths=0.6,
           boxprops={"facecolor": "#EFEEE9", "color": MUTED}, medianprops={"color": INK}, flierprops={"markersize": 3})
a2.set_yticks(range(1, len(keys) + 1), keys, fontsize=8)
a2.set_xscale("log"); a2.set_xticks([0.1, 1, 10, 100], ["0.1", "1", "10", "100"])
a2.set_title("Figure 3b. Response time per call type", loc="left", fontsize=11)
a2.set_xlabel("Response time (s, log scale), successful calls"); a2.grid(axis="y", visible=False)
fig.tight_layout(); fig.savefig(f"{OUT}/metric3_api_calls.png", dpi=200); plt.close(fig)

# Figure 5: errors by cause
causes = collections.Counter()
for e in E:
    er = str(e.get("error") or "")
    if not er or e.get("source") == "frontend": continue  # count each failure once, at the backend
    if "404 Not Found" in er: c = "Retired Gemini model (404)"
    elif "429" in er: c = "Gemini free-tier quota (429)"
    elif "503" in er: c = "Gemini overloaded (503)"
    elif "Invalid API key" in er: c = "SerpApi key not set (401)"
    elif "JSON" in er: c = "Gemini returned bad JSON"
    elif "500" in er: c = "Google Photos server error (500)"
    elif "fetch failed" in er: c = "Network failure reaching Gemini"
    else: c = "Other"
    causes[c] += 1
fig, ax = plt.subplots(figsize=(8, 2.9))
items = causes.most_common()[::-1]
b = ax.barh([i[0] for i in items], [i[1] for i in items], color="#B5785F")
labels_on(ax, b, [i[1] for i in items])
ax.set_title("Figure 5. Backend errors in Cloud Logging, by cause", loc="left", fontsize=11)
ax.set_xlabel("ERROR entries (count)"); ax.grid(axis="y", visible=False)
fig.tight_layout(); fig.savefig(f"{OUT}/logging_errors.png", dpi=200); plt.close(fig)

stats = {"first_entry_utc": first_ts, "signed_in_accounts": len(uids), "steps": steps, "causes": dict(causes),
         "latency": {k: (len(v), round(statistics.median(v), 2)) for k, v in dur.items()},
         "busiest_hour": max(hours, key=lambda h: sum(per_hour[h])).isoformat(), "busiest_hour_calls": max(a + b for a, b in zip(g, o))}
json.dump(stats, open(f"{OUT}/report_stats.json", "w"), indent=1, default=str)
print(json.dumps(stats, indent=1, default=str))
