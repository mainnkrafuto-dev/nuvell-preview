import unittest
import numpy as np
from recognition_rows import Geometry, align_rows, select_box_crops, detect_row_phase

class RowTests(unittest.TestCase):
    def setUp(self):
        self.g=Geometry((5,45,85,125,165),10,40,30,0,130,(8,8,23,22))
        rng=np.random.default_rng(42)
        self.world=np.zeros((250,200,3),np.uint8)
        for k in range(5):
            for x in self.g.xs:
                self.world[10+k*40:40+k*40,x:x+30]=rng.integers(0,256,(30,30,3),dtype=np.uint8)
        # Two physically separate copies of exactly the same icon.
        self.world[10:40,45:75]=self.world[10:40,5:35]
    def test_overlap_and_duplicate_copies(self):
        a=self.world[:130].copy();b=self.world[80:210].copy()
        result=align_rows([a,b],self.g,23)
        self.assertEqual(len(result['slots']),23)
        self.assertEqual(result['observations'],28)
        self.assertEqual(len(result['slots'][10]['observations']),2)
        self.assertEqual(result['slots'][0]['column'],0)
        self.assertEqual(result['slots'][1]['column'],1)
        self.assertFalse(result['autoRegister'])
    def test_obstructed_observation_is_replaced_not_deduplicated(self):
        a=self.world[:130].copy();b=self.world[80:210].copy()
        crops,source,held,aligned=select_box_crops([a,b],self.g,23,[[(5,90,35,120),(45,10,75,40)],[]])
        self.assertEqual(len(crops),23)
        self.assertEqual(aligned['observations'],28)
        self.assertEqual(source[10]['selected']['image'],1)
        self.assertTrue(source[10]['observations'][0]['occluded'])
        self.assertEqual(held,[1])
        self.assertIsNone(crops[1])
        self.assertEqual(source[0]['column'],0)
        self.assertEqual(source[1]['column'],1)
        np.testing.assert_array_equal(crops[10],self.world[90:120,5:35])
    def test_occlusion_manifest_must_match_images(self):
        with self.assertRaises(ValueError):
            select_box_crops([self.world[:130]],self.g,15,[])
    def test_phase_follows_scroll_not_attribute(self):
        # Synthetic icon outlines, random artwork and different starting heights.
        g=Geometry((40,168,296,424,552),None,126,106,80,800,(36,20,78,33))
        rng=np.random.default_rng(52)
        world=np.full((1000,707,3),25,np.uint8)
        for y in range(100,900,126):
            for x in g.xs:
                world[y:y+106,x:x+106]=rng.integers(100,256,(106,106,3),dtype=np.uint8)
        for shift in (0,13,31,53):
            frame=world[shift:shift+850].copy()
            actual,_=detect_row_phase(frame,g)
            self.assertLessEqual(abs((actual-(100-shift)+63)%126-63),3)
        with self.assertRaises(ValueError):detect_row_phase(np.zeros((850,707,3),np.uint8),g)
    def test_missing_overlap_rejected(self):
        with self.assertRaises(ValueError):
            align_rows([self.world[:130].copy(),np.zeros((130,200,3),np.uint8)],self.g,23)
    def test_incomplete_coverage_rejected(self):
        with self.assertRaises(ValueError):
            align_rows([self.world[:130].copy()],self.g,23)

if __name__=='__main__':unittest.main()
