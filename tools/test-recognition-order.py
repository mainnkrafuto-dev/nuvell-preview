import unittest
from recognition_order import anchor_ranges, ordered_proposals, recheck_windows, recheck_result, may_retry_weak_image, apply_weak_image_retry

def r(n,s,element='火'):
    return {'dexNo':n,'element':element,'precise':s}
def ids(rows):
    return [x['proposal']['dexNo'] if x['proposal'] else None for x in rows]

class OrderTest(unittest.TestCase):
    def test_duplicates_and_attribute_reset(self):
        c=[[r(100,.96),r(80,.1)],[r(100,.93),r(80,.3)],[r(90,.94),r(80,.2)],[r(200,.95,'水'),r(70,.2)]]
        self.assertEqual(ids(ordered_proposals(c)),[100,100,90,200])
    def test_conflicting_high_candidate_does_not_force_neighbors(self):
        c=[[r(100,.96),r(80,.1)],[r(150,.999),r(90,.92)],[r(80,.96),r(70,.2)]]
        self.assertEqual(ids(ordered_proposals(c)),[100,90,80])
        self.assertIn('order_conflicts_with_image',ordered_proposals(c)[1]['reasons'])
        self.assertFalse(anchor_ranges([[r(100,.96),r(80,.1)],[r(150,.999),r(90,.2)]])[1])
    def test_unknown_and_weak_remain_review(self):
        c=[[r(100,.96),r(80,.1)],[r(90,.3),r(85,.2)],[r(80,.96),r(70,.2)],[r(70,.81),r(60,.3)]]
        result=ordered_proposals(c)
        self.assertEqual(ids(result),[100,None,80,70])
        self.assertIn('weak_image',result[-1]['reasons'])
        self.assertFalse(any(x['autoRegister'] for x in result))
        self.assertEqual(anchor_ranges(c)[0][1],((0,-100),(0,-80)))
    def test_no_multiple_candidates_per_slot(self):
        self.assertEqual(len(ordered_proposals([[r(100,.95),r(99,.94)]])),1)
    def test_empty(self):
        self.assertEqual(ordered_proposals([]),[])
    def test_recheck_all_slots_and_duplicate_bounds(self):
        c=[[r(100,.96),r(80,.1)],[r(100,.95),r(80,.1)],[r(90,.94),r(80,.2)],[r(80,.96),r(70,.2)]]
        p=ordered_proposals(c)
        w=recheck_windows(p)
        self.assertEqual(w,[((-1,0),(0,-100)),((0,-100),(0,-90)),((0,-100),(0,-80)),((0,-90),(5,0))])
        self.assertTrue(recheck_result(p[1],[r(100,.94),r(95,.5)],w[1])['passesExperimentalDoubleCheck'])
    def test_outside_range_competitor_is_not_discarded(self):
        p=ordered_proposals([[r(100,.96),r(80,.1)],[r(90,.95),r(80,.1)],[r(80,.96),r(70,.2)]])
        result=recheck_result(p[1],[r(150,.99),r(90,.94)],recheck_windows(p)[1])
        self.assertIn('second_image_disagreement',result['reasons'])
        self.assertIn('second_order_conflict',result['reasons'])
        self.assertFalse(result['passesExperimentalDoubleCheck'])
    def test_within_range_wrong_candidate_still_conflict(self):
        p=ordered_proposals([[r(100,.96),r(80,.1)],[r(90,.95),r(80,.1)],[r(80,.96),r(70,.2)]])
        result=recheck_result(p[1],[r(95,.99),r(90,.94)],recheck_windows(p)[1])
        self.assertIn('second_image_disagreement',result['reasons'])
        self.assertIn('second_ambiguous_image',result['reasons'])
        self.assertFalse(result['autoRegister'])
    def test_weak_or_missing_evidence_not_overridden(self):
        p=ordered_proposals([[r(100,.96),r(80,.1)],[r(90,.81),r(80,.1)],[r(80,.96),r(70,.2)]])
        result=recheck_result(p[1],[r(90,.97),r(80,.2)],recheck_windows(p)[1])
        self.assertIn('weak_image',result['reasons'])
        self.assertFalse(result['passesExperimentalDoubleCheck'])
        p=ordered_proposals([[r(100,.96),r(80,.1)],[],[r(80,.96),r(70,.2)]])
        self.assertEqual(recheck_windows(p)[1],((0,-100),(0,-80)))
        self.assertFalse(recheck_result(p[1],[r(90,.97),r(80,.2)],recheck_windows(p)[1])['passesExperimentalDoubleCheck'])
    def test_explicit_attribute_conflict(self):
        p=ordered_proposals([[r(100,.96,'水'),r(80,.1)]])
        self.assertIn('attribute_conflict',recheck_result(p[0],[r(100,.96,'水'),r(80,.1)],recheck_windows(p)[0],'火')['reasons'])
    def test_weak_image_retry_only(self):
        p=ordered_proposals([[r(100,.96),r(80,.1)],[r(90,.95),r(80,.1)],[r(80,.96),r(70,.2)]])
        w=recheck_windows(p)[1]
        primary=recheck_result(p[1],[r(90,.81),r(95,.4)],w)
        self.assertTrue(may_retry_weak_image(primary))
        retry=apply_weak_image_retry(p[1],primary,[r(90,.94),r(95,.4)],w)
        self.assertTrue(retry['passesExperimentalDoubleCheck'])
        self.assertEqual(retry['secondImageTop']['precise'],.81)
        self.assertFalse(retry['autoRegister'])
        self.assertEqual(primary['reasons'],['second_weak_image'])
        for rival in (r(95,.96),r(150,.96),r(90,.84)):
            alternatives=[r(90,.91),rival] if rival['dexNo']!=90 else [rival,r(95,.4)]
            retry=apply_weak_image_retry(p[1],primary,alternatives,w)
            self.assertFalse(retry['passesExperimentalDoubleCheck'])
        for alternatives in ([r(90,.81),r(95,.79)],[r(95,.95),r(90,.81)],[r(90,.95),r(95,.3)]):
            other=recheck_result(p[1],alternatives,w)
            self.assertFalse(may_retry_weak_image(other))
            with self.assertRaises(ValueError):apply_weak_image_retry(p[1],other,[r(90,.94),r(95,.4)],w)
        primary['reasons'].append('initial_anchor_conflict')
        self.assertFalse(may_retry_weak_image(primary))
    def test_unknown_attribute_competitor_is_not_hidden(self):
        c=[[r(100,.96),r(99,.2)],[r(90,.94),r(91,.99,None)],[r(80,.96),r(79,.2)]]
        windows,consistent=anchor_ranges(c)
        self.assertTrue(consistent)
        self.assertIn(1,windows)
        p=ordered_proposals(c)
        self.assertEqual(p[1]['imageTop']['dexNo'],91)
        self.assertIn('unknown_image_attribute',p[1]['reasons'])
        self.assertFalse(recheck_result(p[1],[r(90,.98),r(89,.1)],recheck_windows(p)[1])['passesExperimentalDoubleCheck'])
        good=ordered_proposals([[r(90,.96),r(89,.2)]])[0]
        for competitor in (r(91,.99,None),r(91,.92,'不明')):
            x=recheck_result(good,[r(90,.96),competitor],((-1,0),(5,0)))
            self.assertFalse(x['passesExperimentalDoubleCheck'])
            self.assertFalse(may_retry_weak_image(x))
    def test_nonfinite_competitor_blocks_pass(self):
        c=[[r(90,.96),r(89,.2),r(91,float('nan'))]]
        self.assertIn(0,anchor_ranges(c)[0])
        p=ordered_proposals(c)[0]
        self.assertIn('invalid_image_score',p['reasons'])
        good=ordered_proposals([[r(90,.96),r(89,.2)]])[0]
        x=recheck_result(good,[r(90,.96),r(89,.2),r(91,float('inf'))],((-1,0),(5,0)))
        self.assertIn('second_invalid_image_score',x['reasons'])
        self.assertFalse(x['passesExperimentalDoubleCheck'])
        self.assertFalse(may_retry_weak_image(x))

class AttributePipelineTest(unittest.TestCase):
    def test_all_passes_use_only_selected_attribute(self):
        import importlib.util
        from pathlib import Path
        from unittest.mock import patch
        import numpy as np
        spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        idx=m.Index.__new__(m.Index)
        idx.rows=[{**r(n,0,e),'acquisition':a,'terminalCandidates':[n],'mappingStatus':'active'} for n,e,a in [(100,'火','gacha'),(95,'火','gacha'),(90,'火','gacha'),(200,'水','gacha'),(300,None,'unknown'),(97,'火','other'),(96,'火','unknown')]]
        idx.by_dex={row['dexNo']:i for i,row in enumerate(idx.rows)}
        idx.by_element={e:np.array([i for i,row in enumerate(idx.rows) if row['element']==e and row['acquisition']=='gacha'],dtype=np.intp) for e in m.ELEMENT_ORDER}
        idx.risk_neighbors={100:{95,200,300,97,96},95:{100,200,97}}
        calls=[]
        def rank(crop,indices):
            self.assertEqual(list(indices),[0,1,2])
            return np.array([.98,.5,.2])
        def reference(row):
            self.assertEqual(row['element'],'火')
            self.assertEqual(row['acquisition'],'gacha')
            calls.append(row['dexNo'])
            return row['dexNo']
        idx.rank=rank;idx.reference=reference
        crop=np.zeros((106,106,3),np.uint8)
        def first(q,ref):return {100:.96,95:.5,90:.3}[ref]
        def second(q,ref):return {100:.81,95:.5,90:.3}[ref]
        def retry(q,ref):return {100:.96,95:.5,90:.3}[ref]
        with patch.object(m,'tile_score',first),patch.object(m,'verify_score',second),patch.object(m,'verify_weak_image',retry):
            result=idx.identify_ordered([crop,crop],2,'火')
            self.assertEqual(result['gallerySize'],3)
            self.assertEqual(result['expectedElement'],'火')
            self.assertEqual(result['expectedAcquisition'],'gacha')
            self.assertTrue(all(x['passesExperimentalDoubleCheck'] for x in result['results']))
            self.assertTrue(all(x['weakImageRetry']['passed'] for x in result['results']))
            self.assertFalse(result['autoRegister'])
            self.assertEqual(set(calls),{100,95,90})
            # An obstructed physical slot remains an unknown gap and never
            # becomes a proposal or a candidate comparison.
            calls.clear()
            with self.assertRaises(ValueError):idx.identify_ordered([None],1,'火')
            result=idx.identify_ordered([crop,None,crop],3,'火',capture_holds=[1])
            self.assertEqual([x['slot'] for x in result['results']],[0,1,2])
            gap=result['results'][1]
            self.assertIsNone(gap['proposal'])
            self.assertIn('occluded_capture',gap['reasons'])
            self.assertEqual(gap['compared'],0)
            self.assertFalse(gap['passesExperimentalDoubleCheck'])
            self.assertTrue(result['results'][0]['passesExperimentalDoubleCheck'])
            self.assertTrue(result['results'][2]['passesExperimentalDoubleCheck'])
            # End-to-end entry point: actual geometry -> same-position crop
            # selection -> ordered matcher -> provenance. Keep duplicate copies.
            from recognition_rows import Geometry
            rng=np.random.default_rng(19)
            frame=rng.integers(0,256,(60,250,3),dtype=np.uint8)
            frame[5:45,55:95]=frame[5:45,5:45]
            g=Geometry((5,55,105,155,205),5,50,40,0,60,(12,8,27,22))
            result=idx.identify_box([frame],g,3,'火',[[(55,5,95,45)]])
            self.assertEqual(result['capture']['slots'],3)
            self.assertEqual(result['capture']['occludedHolds'],1)
            self.assertEqual([v['capture']['column'] for v in result['results']],[0,1,2])
            self.assertEqual(result['results'][1]['compared'],0)
            self.assertTrue(result['results'][0]['passesExperimentalDoubleCheck'])
            self.assertTrue(result['results'][2]['passesExperimentalDoubleCheck'])

            self.assertEqual(idx.identify(crop,topk=1,scorer=first,expected_element='火')['lookalikeDexNos'],[95])
            for n in (200,300,97,96):
                with self.assertRaises(ValueError):idx.identify(crop,scorer=first,extra_dex=[n],expected_element='火')
            for e in (None,'不明','木'):
                with self.assertRaises(ValueError):idx.identify_ordered([crop],1,e)
    def test_audit_exclusion_cannot_reenter_via_lookalikes(self):
        import importlib.util
        from pathlib import Path
        import numpy as np
        spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        idx=m.Index.__new__(m.Index)
        idx.rows=[{**r(n,0),'acquisition':'gacha','terminalCandidates':[n],'mappingStatus':'active'} for n in (100,90,80)]
        idx.by_dex={row['dexNo']:i for i,row in enumerate(idx.rows)}
        idx.by_element={'火':np.arange(3)}
        idx.risk_neighbors={90:{100,80},80:{100}}
        def rank(crop,indices):
            self.assertEqual(list(indices),[1,2])
            return np.array([.95,.4])
        idx.rank=rank
        idx.reference=lambda row:row['dexNo']
        crop=np.zeros((106,106,3),np.uint8)
        result=idx.identify(crop,topk=1,scorer=lambda q,n:n/100,expected_element='火',excluded_dex=[100])
        self.assertEqual({x['dexNo'] for x in result['candidates']},{90,80})
        self.assertNotIn(100,result['lookalikeDexNos'])
        with self.assertRaises(ValueError):idx.identify(crop,extra_dex=[100],expected_element='火',excluded_dex=[100])
    def test_coarse_rank_actually_uses_subset(self):
        import importlib.util
        from pathlib import Path
        import numpy as np
        spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        idx=m.Index.__new__(m.Index)
        rng=np.random.default_rng(42)
        v=rng.integers(0,256,(5,12,12,3)).astype(np.float32)
        idx.raw=m.vector(v,m.MASK);idx.ref=m.norm(idx.raw);idx.ref2=m.norm(m.vector(v,m.INNER))
        idx.sq=(idx.raw*idx.raw).mean(1);idx.rect=[.2,.2,.8,.8]
        crop=rng.integers(0,256,(106,106,3),dtype=np.uint8)
        subset=np.array([1,3],dtype=np.intp)
        np.testing.assert_allclose(idx.rank(crop,subset),idx.rank(crop,np.arange(5))[subset],rtol=1e-5,atol=1e-5)

class RangeRecoveryTest(unittest.TestCase):
    def test_recovery_keeps_thresholds_and_all_rivals(self):
        from recognition_order import range_recovery
        p=[r(90,.81),r(85,.45),r(110,.40)]
        a=[r(90,.91),r(85,.5),r(110,.4)]
        b=((0,-100),(0,-80));domain={90,85}
        self.assertTrue(range_recovery(p,a,b,domain))
        for bad in ([r(90,.84),r(85,.5),r(110,.4)],
                    [r(90,.91),r(85,.85),r(110,.4)],
                    [r(90,.91),r(85,.5),r(110,.99)],
                    [r(85,.95),r(90,.7),r(110,.4)]):
            self.assertFalse(range_recovery(p,bad,b,domain))
        with self.assertRaises(ValueError):range_recovery(p,a[:2],b,domain)
        self.assertFalse(range_recovery(p,a,b,{85}))
    def test_recovery_does_not_become_final_retry(self):
        import importlib.util
        from pathlib import Path
        from unittest.mock import patch
        import numpy as np
        spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        idx=m.Index.__new__(m.Index)
        idx.rows=[{**r(n,0),'acquisition':'gacha','terminalCandidates':[n],'mappingStatus':'active'} for n in (100,90,80)]
        idx.by_dex={row['dexNo']:i for i,row in enumerate(idx.rows)}
        idx.by_element={'火':np.arange(3)}
        idx.risk_neighbors={}
        idx.rank=lambda crop,indices:np.array([.95,.6,.4])
        idx.reference=lambda row:row['dexNo']
        crop=np.zeros((106,106,3),np.uint8)
        def first(q,n):return .81 if n==90 else .3
        def recovery(q,n):return .94 if n==90 else .3
        def final(q,n):return .82 if n==90 else .3
        with patch.object(m,'tile_score',first),patch.object(m,'verify_score',final),patch.object(m,'verify_weak_image',recovery):
            result=idx.identify_ordered([crop],1,'火')
        self.assertEqual(result['recognitionStages']['initialPasses'],0)
        self.assertEqual(result['recognitionStages']['rangePasses'],1)
        self.assertEqual(result['recognitionStages']['rangeRecoveryPasses'],1)
        self.assertEqual(result['recognitionStages']['finalPasses'],0)
        self.assertEqual(result['results'][0]['proposal']['dexNo'],90)
        self.assertNotIn('weakImageRetry',result['results'][0])
        self.assertIn('second_weak_image',result['results'][0]['reasons'])

class RangeEvidenceTest(unittest.TestCase):
    def test_every_slot_has_leave_one_out_interval(self):
        from recognition_order import all_anchor_windows
        a=[[r(100,.96),r(99,.2)],[r(90,.80),r(89,.1)],[r(80,.95),r(79,.1)]]
        w,ok=all_anchor_windows(a)
        self.assertTrue(ok)
        self.assertEqual(w,{0:((-1,0),(0,-80)),1:((0,-100),(0,-80)),2:((0,-100),(5,0))})
    def test_conditional_competitor_and_singleton_are_separate(self):
        from recognition_order import range_evidence
        a=[r(90,.81),r(110,.80),r(85,.50)]
        b=((0,-100),(0,-80))
        e=range_evidence(a,{90,85},b)
        self.assertTrue(e['rangeWinnerAgrees'])
        self.assertTrue(e['rangeSeparated'])
        self.assertAlmostEqual(e['rangeMargin'],.31)
        self.assertAlmostEqual(e['globalMargin'],.01)
        single=range_evidence(a,{90},b)
        self.assertTrue(single['singleCandidate'])
        self.assertIsNone(single['rangeMargin'])
        self.assertFalse(range_evidence(a,{85},b)['rangeWinnerAgrees'])
        with self.assertRaises(ValueError):range_evidence(a,{90,89},b)
    def test_head_tail_reads_frozen_candidates_without_repair(self):
        from recognition_order import directional_audit
        a=[r(100,.9),r(90,.9),r(95,.9),None,r(80,.9),r(80,.9)]
        d=directional_audit(a)
        self.assertFalse(d[1]['tail'])
        self.assertFalse(d[2]['head'])
        self.assertFalse(d[3]['head'])
        self.assertTrue(d[4]['head'] and d[4]['tail'])
        self.assertTrue(d[5]['head'] and d[5]['tail'])
        self.assertEqual([x['dexNo'] if x else None for x in a],[100,90,95,None,80,80])

if __name__=='__main__':unittest.main()
