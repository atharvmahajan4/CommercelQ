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
    from portal import parse,query,samples
    a='X,C,2026-05-01,Delivered,A,Books,UP,2,200,12,0'
    def sales(body,rev,mode='append',save=True):
        return post('import',kind='sales',mode=mode,csv=fields+'\n'+body,revision=rev,save=save)
    assert sales(a+'\n'+a,1).status_code==400
    assert sales(a,1,save=False).json()['total']==2
    assert sales(a,1).is_success
    assert sales(a,2).status_code==409
    assert sales(a.replace('200','300'),2,'merge').is_success
    assert post('sql',sql='SELECT SUM(revenue) FROM sales').json()['rows']==[[420]]
    assert sales(a,3,'replace').is_success
    assert c.get('/history').json()[0][0]==3
    assert post('restore',target=3,revision=4).is_success
    assert post('sql',sql='SELECT SUM(revenue) FROM sales').json()['rows']==[[420]]
    assert post('restore',target=3,revision=4).status_code==409
    assert parse('WAREHOUSE,Product,REORDER,Stock\nDelhi,A,15,10','inventory')==[['A','Delhi',10,15]]
    assert post('login',**info).is_success
    assert post('restore',target=3,revision=1).status_code==404
    assert not c.get('/history').json()
    result=query(samples()[0],'SELECT order_id FROM orders ORDER BY order_id',500)
    assert result['rows'][0][0]==501 and result['more']
    print('Import, restore, isolation and batching PASS')
    key=post('recovery-key',password=info['password']).json()['key']
    reset=dict(name=info['name'],key=key,password=secrets.token_hex(16))
    assert post('recover',**reset).is_success
    assert c.get('/data').status_code==401
    assert post('recover',**reset).status_code==400
    assert post('login',**info).status_code==401
    assert post('login',name=reset['name'],password=reset['password']).is_success
    assert c.get('/data').json()['revision']==1
    print('Recovery PASS')
    def stream(payload):
        return c.post('/import',headers={'X-Commerce':'1','Content-Type':'application/json'},content=iter(payload))
    import json
    raw=json.dumps(dict(kind='inventory',revision=1,csv='product,warehouse,stock,reorder\nTea,Delhi,3,7')).encode()
    preview=stream([raw[:10],raw[10:]])
    assert preview.status_code==200 and preview.json()['count']==1
    assert stream([b'x'*1000000]*7).status_code==413
    assert c.get('/data').json()['revision']==1
    print('Streamed preview and size limits PASS')
