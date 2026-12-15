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
if __name__=='__main__':unittest.main()
