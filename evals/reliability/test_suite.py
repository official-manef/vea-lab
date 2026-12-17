from collections import Counter
import json
import unittest

from suite import TASKS, check_frozen, manifest, report, schedule, score


class Suite(unittest.TestCase):
    def test_freeze(self):
        check_frozen()
        self.assertEqual(len(TASKS),90)
        self.assertEqual(len({t['prompt'] for t in TASKS.values()}),90)
        self.assertEqual(set(Counter((t['fmt'],t['level']) for t in TASKS.values()).values()),{10})
        self.assertEqual(len(set(schedule())),810)
        for key in TASKS:
            arms=[a for k,r,a in schedule() if k==key]
            for i in range(3):
                self.assertEqual(len(set(arms[i::3])),3)

    def test_oracles_and_mutations(self):
        for k,t in TASKS.items():
            ref=t['ref']
            self.assertEqual(score(t,ref)['points'],5,k)
            self.assertEqual(score(t,'~~~\n'+ref+'\n~~~')['points'],0,k)
            if t['fmt']=='html':
                bad=[ref.replace('/booking','/wrong'),ref.replace('Daftar','Send'),
                     ref.replace('required=""',''),ref.replace('for="','for="wrong')]
            elif t['fmt']=='json':
                bad=[json.dumps(dict(t['expected'],**{key:False})) for key in t['expected']]
            else:
                bad=[ref.replace('Mulai.','Selesai.'),'2'+ref[1:],ref.replace(' --> ','->')]
            for raw in bad:
                self.assertFalse(score(t,raw)['passed'],k)

    def test_missing_and_transport(self):
        task='json-hard-01'
        base=dict(task=task,arm='base',repeat=0,raw='',status='ok',manifest=manifest(),
                  model='fixture',effort='fixed',revision='test',runtime='offline')
        obs=[base,dict(base,arm='adaptive',raw='{}',repaired=TASKS[task]['ref'],
                       elapsed_ms=0,uncached_input=3,cached_input=5,output_tokens=2),
             dict(base,repeat=1,status='transport')]
        obs[-1].pop('raw')
        r=report(obs)[0]
        b=r['arms']['base']
        a=r['arms']['adaptive']
        self.assertEqual((b['valid'],b['transport'],b['missing'],b['mean_points']),(1,1,88,0))
        self.assertEqual((a['passed'],a['repair_pass']),(0,1))
        self.assertEqual(a['metrics']['tokens_including_cache']['mean'],10)
        self.assertIsNone(a['metrics']['billed_usd']['mean'])
        self.assertEqual(a['metrics']['elapsed_ms']['mean'],0)
        self.assertEqual(r['vs_base']['adaptive']['pairs'],1)
        self.assertEqual(len(report([base,dict(base,effort='other')])),2)
        for bad in [base,dict(base,manifest='bad'),dict(base,repeat=2,cached_input=-5)]:
            with self.assertRaises(ValueError):
                report([base,bad])

    def test_full_fixture(self):
        rows=[]
        token=manifest()
        for key,r,a in schedule():
            rows.append(dict(task=key,repeat=r,arm=a,manifest=token,model='fixture',effort='fixed',
                             runtime='offline',revision='test',status='ok',raw=TASKS[key]['ref']))
        result=report(rows)
        self.assertEqual(len(result),3)
        for group in result:
            for pair in group['vs_base'].values():
                self.assertEqual((pair['tasks'],pair['pairs'],pair['ties']),(30,90,30))
                self.assertEqual(pair['bootstrap95'],[0,0])
