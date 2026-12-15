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
if __name__=='__main__':unittest.main()
