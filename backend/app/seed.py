"""Idempotent synthetic demonstration dataset; not industrial guidance."""
from app.storage import SQLiteDatabase

TYPES = ['motor', 'conveyor', 'pump', 'compressor', 'hydraulic press', 'CNC', 'cooling system']
REPORTS = [('en', 'Unusual vibration and noise'), ('hi', 'मशीन में कंपन और आवाज़ है'), ('mr', 'मशीनमध्ये कंपन आणि आवाज आहे'), ('mixed', 'Pump में vibration और आवाज़ है')]

def seed(database: SQLiteDatabase) -> None:
    database.initialize()
    with database.transaction() as db:
        for i in range(1, 6):
            db.execute('INSERT OR IGNORE INTO departments VALUES (?,?)', (f'd{i}', f'Demo department {i}'))
        for i in range(1, 11):
            db.execute('INSERT OR IGNORE INTO technicians VALUES (?,?,?)', (f't{i}', f'Demo technician {i}', f'd{(i-1)%5+1}'))
        for i in range(1, 26):
            kind = TYPES[(i-1)%len(TYPES)]
            db.execute('INSERT OR IGNORE INTO machines VALUES (?,?,?,?,?,?,?,1)', (f'm{i}', f'Demo {kind} {i}', kind, f'Demo zone {(i-1)%5+1}', f'd{(i-1)%5+1}', 'operational', f't{(i-1)%10+1}'))
        for i in range(1, 101):
            machine = (i-1)%25+1
            symptom = 'overheating vibration' if machine == 1 else 'belt noise' if machine == 2 else 'vibration'
            db.execute('INSERT OR IGNORE INTO maintenance_records VALUES (?,?,?,?,?,?)', (f'mr{i}', f'm{machine}', f't{(i-1)%10+1}', f'2025-{(i-1)%12+1:02d}-15T00:00:00+00:00', symptom, 'Synthetic demonstration record; illustrative observation only.'))
        for i in range(1, 31):
            lang, report = REPORTS[(i-1)%4]
            machine = (i-1)%25+1
            if machine == 2: machine = 3
            symptoms = 'overheating vibration noise' if machine == 1 else 'vibration noise'
            if machine == 1: report = 'Synthetic motor report: overheating and vibration'
            db.execute('INSERT OR IGNORE INTO incidents VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', (f'i{i}', f'm{machine}', 'demo-worker', symptoms, report, lang, 2, 'assigned' if i <= 15 else 'reported', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00', f't{(i-1)%10+1}' if i <= 15 else None, None))
        for i in range(1, 16):
            db.execute('INSERT OR IGNORE INTO work_orders VALUES (?,?,?,?,?,?)', (f'wo{i}', f'i{i}', f'm{3 if i == 2 else i}', f't{(i-1)%10+1}', 'assigned', '2026-01-01T00:00:00+00:00'))
        for i in range(1, 11):
            db.execute('INSERT OR IGNORE INTO knowledge_documents VALUES (?,?,?,?,?)', (f'k{i}', f'Demonstration document {i}', TYPES[(i-1)%len(TYPES)], 'Illustrative synthetic material; not approved safety or maintenance guidance.', 'Synthetic demonstration'))

if __name__ == '__main__':
    import os
    seed(SQLiteDatabase(os.getenv('FACTORYVOICE_DB', 'factoryvoice.db')))
