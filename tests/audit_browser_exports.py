"""Audit the actual downloaded synthetic production session against canonical Python."""
import csv
import hashlib
import importlib.util
import json
import math
from collections import Counter
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[1]
CANONICAL = ROOT.parent / 'T000139-judge-advisor-task'
OUT = ROOT / 'references/validation'
PREFIX = 'H000139-judge-advisor-task'
spec = importlib.util.spec_from_file_location('jas_canonical', CANONICAL / 'src/utils.py')
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)
cfg = yaml.safe_load((CANONICAL / 'config/config.yaml').read_text(encoding='utf8'))['task']
reduced = json.loads((OUT / f'{PREFIX}_reduced.json').read_text(encoding='utf8'))
raw = [json.loads(line) for line in (OUT / f'{PREFIX}_raw.jsonl').read_text(encoding='utf8').splitlines()]
csv_rows = list(csv.DictReader((OUT / f'{PREFIX}_reduced.csv').open(encoding='utf-8-sig', newline='')))
checks = 0

def check(value, label):
    global checks
    checks += 1
    assert value, label

def equal(left, right):
    if isinstance(left, (int, float)) and not isinstance(left, bool) and isinstance(right, (int, float)):
        return math.isclose(left, right, rel_tol=1e-12, abs_tol=1e-10)
    return left == right

check(len(reduced) == len(csv_rows) == 12, 'twelve paired reduced rows')
check(len(raw) == 59, 'all59 expected stages, including two unavailable branches')
check(len({r['trial_id'] for r in reduced}) == len({r['item_id'] for r in reduced}) == 12, 'unique identities')
plans = native.make_plans(12, cfg['conditions'], cfg['item_ids'], cfg['distance_offsets'], cfg['overall_seed'] + 139)
check([r['condition'] for r in reduced] == plans, 'canonical subject139 schedule')
check(Counter(r['assigned_condition'] for r in reduced) == {c: 2 for c in cfg['conditions']}, 'balanced six cells')
for row, csv_row in zip(reduced, csv_rows):
    for key, value in row.items():
        text = csv_row[key]
        try:
            restored = json.loads(text) if text else None
        except json.JSONDecodeError:
            restored = text
        if isinstance(value, str):
            restored = text
        check(equal(value, restored), f'CSV/JSON {row["trial_id"]}:{key}')
    truth = cfg['items'][row['item_id']]['truth']
    for phase in ['initial', 'final']:
        expected = native.entry_outcome(row[f'{phase}_raw_text'], row[f'{phase}_submitted'], row[f'{phase}_rt'],
                                        cfg['numeric_limit'], cfg['plausible_year_min'], cfg['plausible_year_max'])
        if phase == 'final' and row['advice_value'] is None:
            expected['status'] = 'not_presented'
        for key, value in expected.items():
            check(equal(row[f'{phase}_{key}'], value), f'canonical {phase}:{key}')
    advice = native.make_advice(row['initial_value'], truth, row['requested_direction'], row['requested_offset'], cfg['numeric_limit'])
    scores = native.score_pair(row['initial_value'], row['advice_value'], row['final_value'], truth)
    for key, value in {**advice, **scores}.items():
        check(equal(row[key], value), f'canonical advice/score {key}')
    phases = [r for r in raw if r['trial_id'] == row['trial_id']]
    labels = [r['unit_label'] for r in phases]
    expected_labels = ['initial', 'initial_saved', 'unavailable'] if row['advice_value'] is None else ['initial', 'initial_saved', 'advice', 'final', 'final_saved']
    check(labels == expected_labels, 'same logical ID retains initial and revision raw phases')
    for stage in phases:
        label = stage['unit_label']
        flattened = {**stage, **stage['extra_data']}
        for key, value in flattened.items():
            reduced_key = f'{label}_{key}'
            if reduced_key in row:
                check(equal(row[reduced_key], value), f'raw/reduced {row["trial_id"]}:{reduced_key}')
    check(row['pair_complete'] is True, 'both passes processed')
last_initial_end = max(r['onset_time_monotonic_s'] + r['close_time'] for r in raw if r['unit_label'] in ['initial', 'initial_saved'])
first_advice = min(r['onset_time_monotonic_s'] for r in raw if r['unit_label'] == 'advice')
check(last_initial_end < first_advice, 'all initial stages finish before any advice')
items = {r['item_id']: r for r in reduced}
check(items['olympics']['initial_value'] == 0 and items['olympics']['weight_of_advice'] == 0, 'valid zero and unchanged')
check(items['web']['initial_value'] == -10 and items['web']['weight_of_advice'] == 2, 'negative initial and overshoot')
check(items['panama']['weight_of_advice'] == -1, 'unclamped opposite-direction revision')
check(items['gagarin']['initial_raw_text'] == '1888' and items['gagarin']['initial_value'] is None, 'unsubmitted initial draft never imputed')
check(items['nobel']['final_raw_text'] == '1901' and items['nobel']['final_value'] is None, 'unsubmitted final draft never defaults')
for item, phase in [('gagarin', 'initial'), ('nobel', 'final')]:
    check(items[item][f'{phase}_status'] == 'timeout' and 45 <= items[item][f'{phase}_close_time'] < 46, 'natural unchanged45s deadline')
check(items['xray']['initial_status'] == 'invalid_format', 'submitted invalid initial')
check(items['sputnik']['final_status'] == 'invalid_format', 'submitted invalid final')
files = []
for suffix in ['raw.jsonl', 'reduced.csv', 'reduced.json']:
    path = OUT / f'{PREFIX}_{suffix}'
    downloaded = Path.home() / 'Downloads' / path.name
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if downloaded.exists():
        check(path.read_bytes() == downloaded.read_bytes(), 'archive matches actual download bytes')
    files.append({'name': path.name, 'bytes': path.stat().st_size, 'sha256': digest,
                  'original_download_compared': downloaded.exists()})
report = {'status': 'pass', 'checks': checks, 'subject_id': 139, 'synthetic_operator_session': True,
          'runtime': '91d0537eb874933cb504fe675203c83b598c1514', 'reduced_rows': len(reduced), 'raw_rows': len(raw),
          'last_initial_end_monotonic_s': last_initial_end, 'first_advice_onset_monotonic_s': first_advice,
          'initial_status_counts': dict(Counter(r['initial_status'] for r in reduced)),
          'final_status_counts': dict(Counter(r['final_status'] for r in reduced)),
          'weights': [r['weight_of_advice'] for r in reduced],
          'natural_timeout_seconds': {'initial': items['gagarin']['initial_close_time'], 'final': items['nobel']['final_close_time']},
          'files': files, 'limitations': ['Synthetic operator inputs are not participant observations.',
          'Shared post-session operator export panel displays analysis fields including truth; task stages never display truth.',
          'Browser close/crash recovery and physical keyboard/display timing are not established.']}
(OUT / 'browser_export_audit.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print(json.dumps(report, ensure_ascii=False, indent=2))
