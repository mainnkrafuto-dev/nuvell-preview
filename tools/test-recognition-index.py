import importlib.util
import tempfile
import unittest
from pathlib import Path
from PIL import Image
spec=importlib.util.spec_from_file_location('recognition',Path(__file__).with_name('build-recognition-index.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class RecognitionIndexTest(unittest.TestCase):
    def test_features_and_invalid_image(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)/'1.webp'
            Image.new('RGB',(120,120),(20,40,60)).save(p,'WEBP',lossless=True)
            a,d=m.features(p)
            self.assertEqual(len(a),m.STRIDE)
            self.assertEqual((a,d),m.features(p))
            p.write_bytes(b'bad')
            with self.assertRaises(ValueError):m.features(p)
    def test_acquisition_unknown_and_other(self):
        self.assertEqual(m.acquisition(['ガチャ（限定）']),'gacha')
        self.assertEqual(m.acquisition(['フレンドガチャ（恒常）']),'other')
        self.assertEqual(m.acquisition([]),'unknown')
        self.assertEqual(m.acquisition(['ガチャ（限定）','配布（期間限定）']),'unknown')
        self.assertEqual(m.acquisition(['ガチャ（限定）'],'mission'),'other')
    def test_branch_and_retired(self):
        def row(n,form,element='火'):
            return {'dexNo':n,'formation':form,'element':element,'source_url':f'https://game.technophere.com/monst/char/1/#f{n}'}
        active={2:row(2,'進化'),3:row(3,'神化')}
        classes={2:{'familyId':2},3:{'familyId':2}}
        pages={'/monst/char/1/':{2,3}}
        family={2:{2,3}}
        self.assertEqual(m.resolve(1,row(1,'進化前'),active,{},pages,classes,family),([2,3],'review_branch'))
        self.assertEqual(m.resolve(2,active[2],active,{},pages,classes,family),([2],'active'))
        self.assertEqual(m.resolve(4,row(4,'進化'),active,{'4':2},pages,classes,family),([2],'approved_successor'))
        self.assertEqual(m.resolve(1,row(1,'進化前'),{2:active[2]}, {}, {'/monst/char/1/':{2}},classes,{2:{2}}),([2],'single_source_candidate'))
        self.assertEqual(m.resolve(1,{'dexNo':1},active,{},pages,classes,family),([],'unresolved_source'))
    def test_cross_page_family_filter_shadow(self):
        def row(n,form,element,page):
            return {'dexNo':n,'formation':form,'element':element,'source_url':f'https://game.technophere.com/monst/char/{page}/#f{n}'}
        original=row(1,'進化前','木',1)
        active={2:row(2,'獣神化・改','木',1),3:row(3,'獣神化','闇',3)}
        classes={2:{'familyId':2},3:{'familyId':2}}
        pages={'/monst/char/1/':{2},'/monst/char/3/':{3}}
        family={2:{2,3}}
        def resolve(a=active,p=pages,f=family,retired={},shadow=True):
            return m.resolve(1,original,a,retired,p,classes,f,audit_family_filter=shadow)
        self.assertEqual(resolve(shadow=False),([2,3],'review_branch'))
        self.assertEqual(resolve(),([2],'single_source_candidate'))
        self.assertEqual(m.resolve(1,original,active,{},pages,classes,family),([2],'single_source_candidate'))
        # Explicit cross-attribute successor and real same-page choices
        # are not silently removed by the shadow.
        self.assertEqual(resolve(retired={'1':3}),([3],'approved_successor'))
        same={**active,3:row(3,'獣神化','闇',1)}
        self.assertEqual(resolve(a=same,p={'/monst/char/1/':{2,3}}),([2,3],'review_branch'))
        same_element={**active,3:row(3,'獣神化','木',3)}
        self.assertEqual(resolve(a=same_element),([2],'single_source_candidate'))
        unknown={**active,3:row(3,'獣神化',None,3)}
        self.assertEqual(resolve(a=unknown),([2],'single_source_candidate'))
        no_direct={**active,2:row(2,'獣神化・改','闇',1)}
        self.assertEqual(resolve(a=no_direct),([2],'review_branch'))
    def test_approved_mv_routes_and_separate_artwork(self):
        def row(n,form,page):
            return {'dexNo':n,'formation':form,'element':'火','source_url':f'https://game.technophere.com/monst/char/{page}/#f{n}'}
        for normal,mv in m.NORMAL_TO_MV.items():
            active={10001:row(10001,'獣神化・改',normal),10002:row(10002,'獣神化・改',mv),10003:row(10003,'獣神化・改',99999)}
            classes={x:{'familyId':x} for x in active}
            classes[10003]={'familyId':10001}
            pages={f'/monst/char/{normal}/':{10001},f'/monst/char/{mv}/':{10002},'/monst/char/99999/':{10003}}
            family={10001:{10001,10003},10002:{10002}}
            self.assertEqual(m.resolve(normal,row(normal,'進化前',normal),active,{},pages,classes,family),([10001,10002],'review_branch'))
            self.assertEqual(m.resolve(99998,row(99998,'進化',99999),active,{},pages,classes,family),([10003],'single_source_candidate'))
if __name__=='__main__':unittest.main()
