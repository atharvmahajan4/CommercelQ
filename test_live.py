import unittest
from server import validate
class QueryGuard(unittest.TestCase):
    def test_select(self): self.assertEqual(validate('SELECT * FROM products;'),'SELECT * FROM products')
    def test_cte(self): self.assertTrue(validate('WITH c AS (SELECT 1) SELECT * FROM c'))
    def test_denied(self):
        for q in ['DELETE FROM orders','SELECT 1; DROP TABLE orders','SELECT SLEEP(5)','SELECT 1 INTO OUTFILE "/tmp/x"','SELECT 1 /* comment */','SELECT @x','WITH c AS (SELECT 1) UPDATE orders SET id=1']:
            with self.subTest(q=q),self.assertRaises(ValueError): validate(q)
