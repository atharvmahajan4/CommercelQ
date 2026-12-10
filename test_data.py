from seed import generate
from analytics import QUERIES

def test_integrity():
    d=generate(200)
    orders={o[0]:o for o in d['orders']}; items={i[0]:i for i in d['order_items']}
    assert all(i[1] in orders for i in items.values())
    assert all(orders[items[r[1]][1]][3]=='Delivered' for r in d['returns'])
    assert all(r[2]>=orders[items[r[1]][1]][2] for r in d['returns'])
    assert all(i[3]>0 and 0<=i[6]<=100 for i in items.values())

def test_reproducible(): assert generate(10)==generate(10)
def test_catalog():
    assert len(QUERIES)>=60
    assert all(q.count('%s') in (0,2) for q in QUERIES.values())
