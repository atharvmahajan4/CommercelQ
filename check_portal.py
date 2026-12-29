import os,secrets
assert os.getenv('LOCAL_TEST')=='1' and not os.getenv('DATABASE_URL')
from fastapi.testclient import TestClient
from portal import app,fields
with TestClient(app) as c:
    def post(route,**data):
        return c.post('/'+route,json=data,headers={'X-Commerce':'1'})
    info=dict(name=secrets.token_hex(8),password=secrets.token_hex(12))
    assert c.get('/data').status_code==401
    assert post('login',mode='register',**info).is_success
    args=dict(kind='sales',csv=fields+'\n1,abc,2026-12-28,Delivered,Hoodie,Fashion,UP,2,150,-5,0',revision=0,save=True)
    assert post('import',**args).is_success
    assert post('import',**args).status_code==409
    assert post('sql',sql='delete from sales').status_code==400
    assert post('sql',sql='select sum(revenue) from sales').json()['rows']==[[150]]
    assert post('logout').is_success and c.get('/data').status_code==401
    assert post('login',**info).is_success and c.get('/data').json()['revision']==1
    assert post('login',mode='register',name=secrets.token_hex(8),password=info['password']).is_success
    assert c.get('/data').json()['records']==[[],[]]
    assert post('sql',demo=True,sql='select count(*) from orders').json()['rows']==[[30000]]
    print('PASS')
    import base64,io
    from openpyxl import Workbook
    wb=Workbook()
    wb.active.append(fields.split(','))
    wb.active.append([1,'a','2026-12-28','Delivered','Coat','Fashion','UP',1,120,-10,0])
    buf=io.BytesIO()
    wb.save(buf)
    assert post('import',kind='sales',excel=base64.b64encode(buf.getvalue()).decode(),revision=0,save=True).is_success
    assert post('sql',sql='SELECT SUM(profit) FROM sales').json()['rows']==[[-10]]
    print('Excel PASS')
