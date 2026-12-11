"""Limited, local symptom vocabulary. This is not a safety diagnosis."""
import re
from enum import StrEnum

from pydantic import BaseModel


class SymptomStatus(StrEnum):
    AFFIRMED = 'affirmed'
    NEGATED = 'negated'
    UNCERTAIN = 'uncertain'


class NormalizedSymptom(BaseModel):
    symptom: str
    status: SymptomStatus


VOCABULARY = {
    'overheating': ('overheat', 'hot', 'heating', 'garam', 'गर्म', 'गरम', 'तापत', 'तापमान वाढ'),
    'vibration': ('vibration', 'vibrat', 'vibrating', 'shaking', 'kampan', 'कंपन', 'थरथर'),
    'noise': ('noise', 'sound', 'awaz', 'awaaz', 'आवाज', 'आवाज़', 'शोर'),
    'oil_leakage': ('leak', 'leakage', 'तेल गळ', 'तेल रिस', 'तेल लीक'),
    'stoppage': ('stoppage', 'stopped', 'stop', 'not running', 'बंद', 'रुक', 'थांब'),
}


def extract_symptoms(text: str) -> list[NormalizedSymptom]:
    """Classify matches by local clause; conflicting statements are uncertain."""
    statuses: dict[str, set[SymptomStatus]] = {}
    clauses = re.split(r'\bbut\b|\bhowever\b|\blekin\b|लेकिन|परंतु|पण|[.;!?।]', text.casefold())
    for clause in clauses:
        for name, variants in VOCABULARY.items():
            for variant in variants:
                index = clause.find(variant)
                if index < 0:
                    continue
                before, after = clause[max(0, index - 30):index], clause[index + len(variant):index + len(variant) + 30]
                neg_before = re.search(r'\b(no|not|without|nahi|nahin)\s+(?:(?:making|producing|experiencing)\s+)?(?:(?:unusual|excessive)\s+)?$', before)
                neg_after = re.match(r'\s*(?:नहीं|नही|नाही|nahi\b|nahin\b)', after)
                uncertain = re.search(r'\b(maybe|possibly|perhaps|might|shayad)\b|शायद|कदाचित', clause)
                status = SymptomStatus.NEGATED if neg_before or neg_after else SymptomStatus.UNCERTAIN if uncertain else SymptomStatus.AFFIRMED
                statuses.setdefault(name, set()).add(status)
                break
    return [NormalizedSymptom(symptom=name, status=next(iter(values)) if len(values) == 1 else SymptomStatus.UNCERTAIN)
            for name, values in statuses.items()]


def affirmed_concepts(text: str) -> set[str]:
    return {item.symptom for item in extract_symptoms(text) if item.status == SymptomStatus.AFFIRMED}
