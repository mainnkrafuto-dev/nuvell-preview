import unittest
from recognition_mapping import mapping_for, review_plan, audit_catalog
def row(n,status,ids,form='獣神化',page='/1/',element='火'):
    return {'dexNo':n,'mappingStatus':status,'terminalCandidates':ids,'formation':form,'sourcePage':page,'element':element,'acquisition':'gacha'}
class MappingTest(unittest.TestCase):
    def setUp(self):
        self.rows=[row(10,'active',[10]),row(11,'active',[11]),row(1,'single_source_candidate',[10],'進化前'),row(2,'review_branch',[10,11],'進化前'),row(3,'approved_successor',[10],'進化'),row(4,'single_source_candidate',[10],'進化前','/different/'),row(5,'single_source_candidate',[99],'進化前'),row(6,'review_branch',[10],'進化前')]
        self.by={r['dexNo']:r for r in self.rows}
    def test_mapping_types(self):
        for n,expected in [(10,'exact_active'),(1,'single_target_review'),(2,'choose_target'),(3,'approved_successor'),(4,'unresolved'),(5,'unresolved'),(6,'choose_target')]:
            self.assertEqual(mapping_for(n,self.by)['mappingDecision'],expected)
        self.assertIsNone(mapping_for(2,self.by)['suggestedDexNo'])
        self.assertEqual(len(audit_catalog(self.rows)['issues']),2)
    def test_no_writes_and_duplicates_preserved(self):
        def item(i,n,passed=True,proposal=None):
            return {'slot':i,'stage1':{'candidate':{'dexNo':n}},'proposal':{'dexNo':n if proposal is None else proposal},'passesExperimentalDoubleCheck':passed,'headTail':{'head':True,'tail':True}}
        p=review_plan([item(0,10),item(1,10),item(2,1),item(3,2),item(4,10,False),item(5,10,True,11)],self.rows)
        self.assertEqual(p['counts'],{'registration_preview':2,'mapping_review':2,'recognition_review':2})
        self.assertEqual([x['sourceDexNo'] for x in p['slots']],[10,10,1,2,10,10])
        self.assertFalse(any(x['autoRegister'] for x in p['slots']))
        with self.assertRaises(ValueError):review_plan([item(0,10),item(0,11)],self.rows)
    def test_filter_conflicts(self):
        b=dict(self.by);b[10]={**b[10],'element':'水'}
        self.assertEqual(mapping_for(1,b)['mappingDecision'],'unresolved')
if __name__=='__main__':unittest.main()
