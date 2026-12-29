"""Generate site/og.svg and site/og.png (1200x630) from site/data/groups.json.

Needs Playwright (pip install playwright && playwright install chromium). Run it by hand when the
numbers change. The publish workflow does not run it.
usage: python3 scripts/make_og.py
"""
import html, json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
GROUPS_JSON = SITE / "data" / "groups.json"

W, H = 1200, 630
MAP_X, MAP_Y, MAP_W, MAP_H = 56, 178, 1088, 398

PALETTE = {
    "a": (247, 185, 180),  # #f7b9b4
    "b": (250, 219, 120),  # #fadb78
    "c": (169, 205, 240),  # #a9cdf0
    "d": (205, 189, 235),  # #cdbdeb
    "e": (211, 205, 196),  # #d3cdc4
}
HEX = {k: "#%02x%02x%02x" % v for k, v in PALETTE.items()}


def squarify(items, x, y, w, h):
    out = []
    tot = sum(i["v"] for i in items)
    if tot <= 0 or w <= 0 or h <= 0:
        return out
    q = [{"i": i, "a": i["v"] / tot * w * h} for i in sorted(items, key=lambda r: r["v"], reverse=True)]

    def worst(row, side):
        t = sum(c["a"] for c in row)
        if t <= 0 or side <= 0:
            return float("inf")
        return max(max(side * side * c["a"] / (t * t), t * t / (side * side * c["a"])) for c in row)

    while q:
        s = min(w, h)
        row = [q.pop(0)]
        while q and worst(row + [q[0]], s) <= worst(row, s):
            row.append(q.pop(0))
        t = sum(c["a"] for c in row)
        d = t / s
        o = 0.0
        for c in row:
            ln = c["a"] / d if d > 0 else 0.0
            if w >= h:
                out.append({"i": c["i"], "x": x, "y": y + o, "w": d, "h": ln})
            else:
                out.append({"i": c["i"], "x": x + o, "y": y, "w": ln, "h": d})
            o += ln
        if w >= h:
            x += d
            w -= d
        else:
            y += d
            h -= d
    return out


def compute_layout(groups):
    kinds = []
    for k in ("a", "b", "c", "d", "e"):
        v = sum(g["weekly_hours"] for g in groups if g["kind"] == k)
        kinds.append({"k": k, "v": v})
    outer = squarify(kinds, MAP_X, MAP_Y, MAP_W, MAP_H)
    rects = []
    for d in outer:
        k = d["i"]["k"]
        sub = [{"g": g, "v": g["weekly_hours"]} for g in groups if g["kind"] == k]
        for r in squarify(sub, d["x"] + 2, d["y"] + 2, d["w"] - 4, d["h"] - 4):
            rects.append({
                "x": r["x"] + 1.5,
                "y": r["y"] + 1.5,
                "w": max(1.0, r["w"] - 3.0),
                "h": max(1.0, r["h"] - 3.0),
                "g": r["i"]["g"],
            })
    return rects


def write_svg(groups, rects, total_hours, measured_groups, total_groups, study_count):
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
        '<defs>',
        '<pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">',
        '<line x1="0" y1="0" x2="0" y2="8" stroke="#d9d6de" stroke-width="1.5"/>',
        '</pattern>',
        '</defs>',
        f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
        '<rect x="56" y="42" width="1088" height="4" fill="#1b1a22"/>',
        '<text x="56" y="96" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="46" font-weight="800" fill="#1b1a22" letter-spacing="-1">Time real estate</text>',
        f'<text x="56" y="138" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="24" font-weight="500" fill="#5a5866">Americans work {total_hours/1e9:.0f} billion hours a week. Few of them have been timed.</text>',
        f'<text x="1144" y="96" text-anchor="end" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="#b3261e">{measured_groups} of {total_groups} groups</text>',
        '<text x="1144" y="124" text-anchor="end" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="16" fill="#5a5866">timed since 2015</text>',
    ]
    for r in rects:
        g = r["g"]
        fill = HEX[g["kind"]]
        ev = g["evidence"]
        if ev == "measured":
            parts.append(f'<rect x="{r["x"]:.1f}" y="{r["y"]:.1f}" width="{r["w"]:.1f}" height="{r["h"]:.1f}" rx="3" fill="{fill}" stroke="#1b1a22" stroke-width="1.8"/>')
        elif ev == "thin":
            rgb = PALETTE[g["kind"]]
            pale = tuple(round(c * 0.36 + 255 * 0.64) for c in rgb)
            parts.append(f'<rect x="{r["x"]:.1f}" y="{r["y"]:.1f}" width="{r["w"]:.1f}" height="{r["h"]:.1f}" rx="3" fill="rgb{pale}" stroke="{fill}" stroke-width="1.5"/>')
        else:
            parts.append(f'<rect x="{r["x"]:.1f}" y="{r["y"]:.1f}" width="{r["w"]:.1f}" height="{r["h"]:.1f}" rx="3" fill="url(#hatch)" stroke="#d9d6de" stroke-width="1.2"/>')
        if r["w"] > 105 and r["h"] > 44:
            lines = [""]
            for word in g["name"].split():  # wrap at about 8.4px a letter
                if lines[-1] and (len(lines[-1]) + 1 + len(word)) * 8.4 > r["w"] - 16:
                    lines.append(word)
                else:
                    lines[-1] = f"{lines[-1]} {word}".strip()
            y = r["y"] + 24
            for line in lines:
                parts.append(f'<text x="{r["x"]+9:.1f}" y="{y:.1f}" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#1b1a22">{html.escape(line)}</text>')
                y += 18
            if y + 6 < r["y"] + r["h"]:
                parts.append(f'<text x="{r["x"]+9:.1f}" y="{y+1:.1f}" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="13" fill="#3a3846">{round(g["weekly_hours"]/1e6)}M hrs</text>')
    parts.append(f'<text x="56" y="606" font-family="Overpass, system-ui, Helvetica, Arial, sans-serif" font-size="15" fill="#5a5866">Source: US BLS 2025, O*NET 31.0, and {study_count} time studies   ·   Solid = timed since 2015   ·   Pale = thin   ·   Hatched = none found</text>')
    parts.append('</svg>\n')
    (SITE / "og.svg").write_text("\n".join(parts), encoding="utf-8")


def write_png():
    """Draw og.svg in a browser so the picture uses the site's own font."""
    from playwright.sync_api import sync_playwright

    font = "https://fonts.googleapis.com/css2?family=Overpass:wght@400;600;700;800&display=block"
    page_html = f'<link rel="stylesheet" href="{font}"><style>body{{margin:0}}svg{{display:block}}</style>' + (SITE / "og.svg").read_text(encoding="utf-8")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": W, "height": H})
        page.set_content(page_html, wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        page.screenshot(path=str(SITE / "og.png"))
        browser.close()


def build_og():
    groups = json.loads(GROUPS_JSON.read_text(encoding="utf-8"))
    studies = json.loads((SITE / "data" / "studies.json").read_text(encoding="utf-8"))
    total_hours = sum(g["weekly_hours"] for g in groups)
    measured_groups = sum(1 for g in groups if g["evidence"] == "measured")
    rects = compute_layout(groups)
    write_svg(groups, rects, total_hours, measured_groups, len(groups), len(studies))
    write_png()


if __name__ == "__main__":
    build_og()
    print("ok: wrote site/og.svg and site/og.png")
