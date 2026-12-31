"""Compare a Lab export to the pinned Core audit and the recorded upstream observations."""
import csv
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import discovery
import library_build
import public_views
from vercel_build import CORE


def table(path):
    with path.open(encoding='utf8', newline='') as f:
        records = list(csv.DictReader(f))
    rows = {row['id']: row for row in records}
    if len(rows) != len(records):
        raise ValueError('Duplicate source ID')
    return rows


class Provenance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sources = {r['id']: r for r in public_views.load(core / 'registry/sources.json')['sources']}
        cls.audit = public_views.load(core / 'registry/skill-audit.json')['skills']
        cls.adapters = public_views.load(core / 'registry/adaptations.json')
        cls.prompts = public_views.load(core / 'registry/prompt-sources.json')
        cls.history = table(library_build.LIB / 'sources.csv')
        cls.rows = table(out / 'sources.csv')
        cls.home = (out / 'index.html').read_text('utf8')
        cls.public = set(cls.adapters) - {'memory'}

    def test_review_dates_and_observations(self):
        refs, _ = json.JSONDecoder().raw_decode(self.home.split('const sources = ', 1)[1])
        dates = {row[2]: row[4] for row in refs}
        self.assertEqual(self.rows.keys(), self.sources.keys() | self.prompts['sources'].keys())
        for ref, row in self.rows.items():
            self.assertEqual(row['core_revision'], CORE)
            self.assertEqual(dates[row['url']], row['last_review_utc'])
            old = self.history.get(ref, {})
            for field in ('checked_utc', 'default_head_at_check'):
                self.assertEqual(row[field], old.get(field, ''), ref)
            if ref in self.prompts['sources']:
                self.assertEqual(row['last_review_utc'], self.prompts['reviewed_utc'])
                self.assertEqual(row['registry_revision_or_digest'], self.prompts['sources'][ref]['sha256'])
                self.assertEqual((row['use'], row['public_skill_pins']), ('reference only', '{}'))
                continue
            source = self.sources[ref]
            self.assertEqual(row['registry_revision_or_digest'], source['revision'])
            self.assertEqual(row['review_revision'], source.get('review_revision', ''))
            reviews = [source['access_date'], source.get('review_extended_utc', '')]
            reviews += [d['pins'][ref]['reviewed_utc'] for d in self.adapters.values() if ref in d.get('pins', {})]
            self.assertEqual(row['last_review_utc'], max(reviews), ref)

    def test_guide_pins_and_memory_boundary(self):
        credits, _ = json.JSONDecoder().raw_decode(self.home.split('const credits = ', 1)[1])
        for ref, source in self.sources.items():
            row = self.rows[ref]
            expected = {k for k in self.public if ref in self.audit[k]['upstream']}
            pins = json.loads(row['public_skill_pins'])
            self.assertEqual(pins.keys(), expected)
            self.assertEqual(row['public_skills'], ' | '.join(sorted(expected)))
            local = ref in self.audit['memory']['upstream']
            self.assertEqual(row['local_memory'], 'yes' if local else 'no')
            self.assertEqual(row['use'], 'public guide' if expected else 'local memory' if local else 'index only')
            if expected or local:
                self.assertNotIn('No guide attribution', row['review_notes'])
            for key in expected | ({'memory'} if local else set()):
                rev = self.audit[key]['upstream'][ref]
                override = self.adapters[key].get('pins', {}).get(ref)
                committed = (override['commit_date'] if override else source['review_commit_date'])[:10]
                reviewed = override['reviewed_utc'] if override else source.get('review_extended_utc', source['access_date'])
                self.assertEqual(credits['dates'][key][rev], [reviewed, committed])
                if key == 'memory':
                    self.assertIn('/blob/' + rev + '/', row['review_license_evidence'])
                    continue
                pin = pins[key]
                self.assertEqual((pin['revision'], pin['reviewed_utc'], pin['commit_date']), (rev, reviewed, committed))
                self.assertTrue(pin['license_evidence'].startswith(row['url'] + '/blob/' + rev + '/'))
        self.assertFalse((out / 'skills/memory.md').exists())

    def test_evidence_in_directory(self):
        directory, _ = json.JSONDecoder().raw_decode(self.home.split('id="directory">')[1])
        self.assertEqual(set(directory['skills']), self.public)
        for key in self.public:
            record = self.audit[key]
            evidence = directory['skills'][key]['evidence']
            self.assertEqual(evidence['gap'], record['gap'])
            if record['score'] == 3:
                self.assertEqual(evidence['scope'], record['tested_scope'])
                self.assertEqual(evidence['test'], record['test'])
                source, line = record['test'].split('#L')
                self.assertIn('def test_', (core/source).read_text().splitlines()[int(line)-1])
            else:
                self.assertEqual(set(evidence), {'gap'})

    def test_scoped_license_for_reincarnation(self):
        notice = (core / 'skills/reincarnation/NOTICE').read_text('utf8')
        self.assertIn('skills/frontend-design only', notice)
        row = self.rows['anthropics-skills']
        pin = json.loads(row['public_skill_pins'])['reincarnation']
        path = 'skills/frontend-design/LICENSE.txt'
        self.assertIn(path, self.sources['anthropics-skills']['audited_files'])
        self.assertEqual(pin['license_evidence'], row['url'] + '/blob/' + pin['revision'] + '/' + path)
        self.assertTrue(row['license_evidence_at_pin'].endswith('/skills/webapp-testing/LICENSE.txt'))

    def test_immutable_core_links(self):
        tree = f'{discovery.CORE}/tree/{CORE}'
        blob = f'{discovery.CORE}/blob/{CORE}/'
        self.assertIn(blob + 'registry/sources.json', self.home)
        self.assertIn(tree, (out / 'agent.md').read_text('utf8'))
        for key in self.public:
            self.assertIn(blob + f'skills/{key}/SKILL.md', (out / f'skills/{key}.md').read_text('utf8'))
        with ZipFile(out / 'vea-chat.zip') as archive:
            self.assertIn(tree, archive.read('vea-chat/SKILL.md').decode())

    def test_bad_dates_and_license_evidence(self):
        ref = 'heygen-com-hyperframes'
        source = self.sources[ref]
        pin = self.adapters['vea-video-motion']['pins'][ref]
        for change in (dict(reviewed_utc='2026-02-30'), dict(reviewed_utc='2000-01-01'),
                       dict(license_evidence=source['license_evidence']),
                       dict(audited_files={**pin['audited_files'], 'LICENSE': '0' * 64})):
            with self.subTest(change=next(iter(change))), self.assertRaises(ValueError):
                public_views.review_pin(source, {**pin, **change})
        with self.assertRaises(ValueError):
            public_views.review_day({**source, 'review_extended_utc': '2000-01-01'})

    def test_stale_audit_or_prompt_evidence(self):
        original = public_views.load

        def stale(path):
            obj = original(path)
            if path.name == 'skill-audit.json':
                obj['skills']['memory']['upstream']['mem0-library'] = self.sources['mem0-library']['revision']
            if path.name == 'prompt-sources.json':
                obj['sources']['openai']['sha256'] = '0' * 64
            return obj

        with patch.object(public_views, 'load', stale), self.assertRaisesRegex(ValueError, 'Skill audit mismatch'):
            public_views.source_catalog(core)
        with tempfile.TemporaryDirectory() as tmp, patch.object(library_build, 'load', stale):
            with self.assertRaisesRegex(ValueError, 'Prompt review changed'):
                library_build.write_sources(Path(tmp), core, self.public)

    def test_unrelated_history_does_not_transfer(self):
        ref = 'mattpocock-skills-requirements'
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            history = {**self.history, ref: {**self.history[ref], 'registry_revision_or_digest': '0' * 40}}
            with (folder / 'sources.csv').open('w', encoding='utf8', newline='') as f:
                writer = csv.DictWriter(f, fieldnames=list(history[ref]))
                writer.writeheader()
                writer.writerows(history.values())
            export = folder / 'export'
            export.mkdir()
            with patch.object(library_build, 'LIB', folder):
                library_build.write_sources(export, core, self.public)
            row = table(export / 'sources.csv')[ref]
            self.assertEqual((row['checked_utc'], row['default_head_at_check']), ('', ''))


if __name__ == '__main__':
    core, out = map(Path, sys.argv[1:])
    unittest.main(argv=sys.argv[:1], verbosity=2)
