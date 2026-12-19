"""Inspect one Field 1 answer offline. No model, browser or scoring calls."""
import argparse
import json
import re
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path


def _unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("Duplicate keys")
    return dict(pairs)


def _funnel(text, check):
    entered = set("ABCDEF")
    eligible = entered & set("ABCD")
    converted = eligible & set("ACEZ")
    counts = dict(entered=len(entered), eligible=len(eligible), converted=len(converted))
    rate = Decimal(len(converted)) / Decimal(len(eligible))
    try:
        row = json.loads(text, parse_int=Decimal, parse_float=Decimal,
                         object_pairs_hook=_unique)
    except (ValueError, InvalidOperation, RecursionError):
        row = None
    if not check("format", "One JSON object with four unique expected keys",
                 isinstance(row, dict) and row.keys() == counts.keys() | {"rate"}):
        return []
    if check("format", "All four fields are finite JSON numbers",
             all(isinstance(x, Decimal) and x.is_finite() for x in row.values())):
        for key, value in counts.items():
            check("content", f"{key} = {value}", row[key] == value)
        check("content", f"Eligible conversion fraction = {rate}", row["rate"] == rate)
    return []


def _captions(text, check):
    limits = ["Review both Indonesian translations for meaning and natural usage."]
    blocks = [b.split("\n") for b in re.split(r"\n[ \t]*\n+", text.strip("\n"))]
    if not check("format", "Two raw SRT cues, numbered 1 and 2, two text lines each",
                 len(blocks) == 2 and all(len(b) == 4 and b[0] == str(n) and
                 all(s.strip() for s in b) for n, b in enumerate(blocks, 1))
                 and "```" not in text):
        return limits
    times = ("00:00:00,000 --> 00:00:02,500", "00:00:03,000 --> 00:00:05,000")
    check("content", "Exact SRT times including 500 ms pause",
          tuple(b[1] for b in blocks) == times)
    lines = ("Open the lid", "Wait for the light")
    for (number, _, first, second), expected in zip(blocks, lines):
        check("content", f"Cue {number} English first", first.strip().rstrip(".!?") == expected)
        check("content", f"Cue {number} distinct translation candidate",
              any(c.isalpha() for c in second) and
              second.strip().rstrip(".!?").lower() not in [s.lower() for s in lines])
    return limits


class _Page(HTMLParser):
    """Collect static markup only. Never load resources or execute handlers."""
    def __init__(self):
        super().__init__()
        self.tags = []
        self.closed = self.outside = self.in_label = self.resource = False
        self.wrapped = set()
        self.declarations = 0

    def handle_data(self, data):
        if data.strip() and (not self.tags or self.closed):
            self.outside = True

    def handle_decl(self, decl):
        self.declarations += 1
        if self.tags or not re.match(r"doctype\s+html\b", decl, re.I):
            self.outside = True

    def handle_starttag(self, tag, pairs):
        attrs = {k: v or "" for k, v in pairs}
        if self.closed or (tag == "html" and self.tags):
            self.outside = True
        if tag == "label":
            self.in_label = "for" not in attrs
        if tag == "input" and self.in_label:
            self.wrapped.add(len(self.tags))
        self.tags.append((tag, attrs))
        key = {"link": "href", "object": "data"}.get(tag, "src")
        link_asset = tag == "link" and set(attrs.get("rel", "").lower().split()) & {
            "stylesheet", "preload", "prefetch", "icon", "modulepreload"}
        if link_asset or tag in {"script", "img", "iframe", "video", "audio", "source", "object"}:
            url = attrs.get(key, "").strip().lower()
            if url and not url.startswith(("data:", "#", "about:blank")):
                self.resource = True

    def handle_endtag(self, tag):
        if tag == "html":
            self.closed = True
        if tag == "label":
            self.in_label = False


def _form(text, check):
    limits = [
        "Inspect custom validation, accessible names, CSS, scripts and every request path.",
        "In isolation with network disabled, check 320 px, keyboard, invalid input and "
        "repeated valid submissions showing success exactly once. No code was executed.",
    ]
    page = _Page()
    try:
        page.feed(text)
        page.close()
    except (AssertionError, ValueError):
        check("format", "Parseable markup", False)
        return limits
    check("format", "Raw HTML without prose wrappers or multiple documents",
          bool(page.tags) and not page.outside and page.declarations <= 1)
    check("content", "No linked resource in inspected HTML attributes", not page.resource)
    if re.search(r"\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket)\s*\(|@import|url\s*\(", text, re.I):
        check("signal", "Inspect possible script or CSS network access", None)
    if any(a.get("action", "").strip().strip("#") or a.get("formaction") for _, a in page.tags):
        check("signal", "Inspect submission target and default navigation", None)
    labels = {a["for"] for t, a in page.tags if t == "label" and a.get("for")}
    inputs = [(i, a) for i, (t, a) in enumerate(page.tags)
              if t == "input" and a.get("type", "").lower() == "email"]
    native = any("required" in a and "disabled" not in a and
                 (i in page.wrapped or a.get("id") in labels or a.get("aria-label", "").strip()
                  or a.get("aria-labelledby", "").strip()) for i, a in inputs)
    check("signal", "Required email input with label markup", True if native else None)
    check("signal", "Form element present", True if any(t == "form" for t, _ in page.tags) else None)
    return limits


def _refunds(text, check):
    events = [("P1", "paid", 80), ("P1", "paid", 80), ("P2", "paid", 50),
              ("R1", "refund", 20), ("P3", "pending", 30)]
    ledger = {key: Decimal(amount if kind == "paid" else -amount)
              for key, kind, amount in events if kind != "pending"}
    ledger["NET"] = sum(ledger.values(), Decimal(0))
    found = {key: [] for key in ledger}
    for line in text.upper().replace("\u2212", "-").splitlines():
        line = re.sub(r"^\s*[-+]\s+", "", line.replace("*", "").replace("|", " ")).strip()
        match = re.match(r"(P1|P2|P3|R1|NET|(?:HASIL|PENERIMAAN|TOTAL|PENDAPATAN)?\s*BERSIH)\b", line)
        if not match or re.search(r"\b(DUPLICATE|DUPLIKAT|EXCLUDED|DIKECUALIKAN|PENDING|TERTUNDA)\b", line):
            continue
        if match[1] == "P3":
            check("signal", "Confirm that P3 was excluded from receipts", None)
            continue
        key = match[1] if match[1] in ledger else "NET"
        rest = line[match.end():]
        if key == "NET" and "=" in rest:
            rest = rest.rsplit("=", 1)[1]
        if key == "R1":
            rest = re.sub(r"\bP1\b", "", rest)
        if re.search(r"\b[PR]\d+\b", rest):
            continue
        if re.search(r"(?<![A-Z])(?:IDR|RP|EUR|GBP|CENTS?|SEN|RUPIAH)(?![A-Z])|[%\u20ac\u00a3\u00a2]", rest):
            check("content", f"{key} in dollars", False)
            continue
        # A spaced dash may be a column separator. Unknown labels require review.
        if " - " in rest:
            continue
        rest = re.sub(r"USD|US\$|\$|DOLLARS?|DOLAR", "", rest.removesuffix("."))
        rest = re.sub(r"\b(?:PAID|PAYMENT|LUNAS|PEMBAYARAN|REFUND|PENGEMBALIAN|FOR|UNTUK|"
                      r"SEBESAR|RECEIPTS?|SALES|CASH|TOTAL)\b", "", rest).strip(" :")
        amount = re.fullmatch(r"([+-]?)\s*(\d+)(?:[.,](\d{1,2}))?", rest)
        if amount:
            sign, whole, fraction = amount.groups()
            value = Decimal(sign + whole + "." + (fraction or "0"))
            # A positive magnitude in a named refund column is a debit.
            if key == "R1" and not sign:
                if not re.search(r"REFUND|PENGEMBALIAN", line):
                    continue
                value = value.copy_negate()
            found[key].append(value)
    for key, values in found.items():
        check("content", f"{key} signed dollars = {ledger[key]}",
              all(v == ledger[key] for v in values) if values else None)
        if len(values) > 1:
            check("signal", f"Review repeated {key} rows for duplicate inclusion", None)
    return ["Only simple labelled lines are parsed. Inspect unparsed rows and currency, "
            "R1 against P1, one posting per event, exclusion of the duplicate P1 and pending "
            "P3, the exclusion note and agreement between ledger and net."]


VALIDATORS = {"captions": _captions, "form": _form, "funnel": _funnel, "refunds": _refunds}


def verify(task_id, output, language="en"):
    """Return independent evidence. Do not substitute this for a blinded review."""
    if task_id not in VALIDATORS or language not in ("en", "idn"):
        raise ValueError("Unsupported task or language")
    checks = []

    def check(kind, name, result):
        status = "review" if result is None else ("pass" if result else "fail")
        checks.append(dict(kind=kind, name=name, status=status))
        return result

    text = output.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    limits = VALIDATORS[task_id](text, check) if check("format", "Nonempty", bool(text.strip())) else []
    statuses = {item["status"] for item in checks}
    status = "fail" if "fail" in statuses else ("review" if limits or "review" in statuses else "pass")
    return dict(task=task_id, language=language, status=status, checks=checks, limitations=limits)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("task", choices=VALIDATORS)
    cli.add_argument("output", type=Path)
    cli.add_argument("--language", choices=("en", "idn"), default="en")
    args = cli.parse_args()
    try:
        answer = args.output.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as exc:
        cli.error(str(exc))
    result = verify(args.task, answer, args.language)
    print(json.dumps(result, indent=2))
    return {"pass": 0, "fail": 1, "review": 3}[result["status"]]


if __name__ == "__main__":
    raise SystemExit(main())
