"""Evaluate labeled synthetic pairs through the real deterministic radar."""
import asyncio
import csv
import json
import tempfile
import argparse
from collections import Counter
from pathlib import Path

from app.domain import Role, User
from app.duplicate_radar import DuplicateRadar
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data' / 'evaluation'


def metrics(items):
    counts = Counter((row['expected'] == 'active_duplicate', row['predicted'] == 'active_duplicate') for row in items)
    tp, fp, fn, tn = counts[True, True], counts[False, True], counts[True, False], counts[False, False]
    precision = tp / (tp + fp) if tp + fp else 0
    recall = tp / (tp + fn) if tp + fn else 0
    historical = [row for row in items if row['expected'] == 'historical_pattern']
    return {'count': len(items), 'accuracy': (tp + tn) / len(items) if items else 0,
            'precision': precision, 'recall': recall,
            'f1': 2 * precision * recall / (precision + recall) if precision + recall else 0,
            'confusion_matrix': {'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn},
            'historical_expected': len(historical),
            'historical_correct': sum(row['predicted'] == 'historical_pattern' for row in historical)}


async def evaluate(cases, service):
    radar = DuplicateRadar(service)
    user = User(id='evaluation-supervisor', role=Role.SUPERVISOR)
    results = []
    for case in cases:
        with service.database.transaction(write=True) as db:
            db.execute('DELETE FROM work_orders')
            db.execute('DELETE FROM incidents')
            db.execute('INSERT INTO incidents VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                       ('candidate', 'm1' if case['machine'] == 'same' else 'm2', 'synthetic', case['candidate'],
                        case['candidate'], case['language'], 1, case['status'], '2026-01-01T00:00:00+00:00',
                        '2026-01-01T00:00:00+00:00', None, None))
        matches = await radar.search(user, 'm1', case['report'])
        results.append({**case, 'predicted': matches[0]['category'] if matches else 'none'})
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cases', default='duplicate_radar_cases.json')
    parser.add_argument('--output-prefix', default='duplicate_radar_results')
    args = parser.parse_args()
    cases = json.loads((DATA / args.cases).read_text(encoding='utf-8'))
    with tempfile.TemporaryDirectory() as directory:
        database = SQLiteDatabase(Path(directory) / 'evaluation.db')
        seed(database)
        results = asyncio.run(evaluate(cases, Service(database)))
    held = [row for row in results if row['split'] == 'held_out']
    summary = {'definition': 'Positive means an active duplicate; historical patterns are negative for the binary metrics.',
               'held_out': metrics(held), 'tuning': metrics([row for row in results if row['split'] == 'tuning']),
               'by_language': {lang: metrics([row for row in held if row['language'] == lang]) for lang in sorted({row['language'] for row in held})},
               'false_positives': [row for row in held if row['expected'] != 'active_duplicate' and row['predicted'] == 'active_duplicate'],
               'false_negatives': [row for row in held if row['expected'] == 'active_duplicate' and row['predicted'] != 'active_duplicate']}
    (DATA / f'{args.output_prefix}.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    with (DATA / f'{args.output_prefix}.csv').open('w', encoding='utf-8', newline='') as file:
        writer = csv.DictWriter(file, fieldnames=list(results[0]))
        writer.writeheader()
        writer.writerows(results)
    print(json.dumps(summary, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()
