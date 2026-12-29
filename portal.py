import os, csv, io, json, sqlite3, time, secrets, hashlib, re, gzip, threading
from datetime import date
from pathlib import Path
from contextlib import contextmanager, closing
from collections import defaultdict
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, Response, JSONResponse

app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
url=os.getenv('DATABASE_URL')
client=os.getenv('GOOGLE_CLIENT_ID','')
local=os.getenv('LOCAL_TEST')=='1' and not url
@contextmanager
def connection():
    if not url and not local:raise HTTPException(503,'Private workspaces are not configured')
    if local:
        with closing(sqlite3.connect('test.db')) as c, c:
            yield lambda q,p=():c.execute(q,p)
    else:
        import psycopg
        for delay in (0,0.5,1.5):
            time.sleep(delay)
            try:
                conn=psycopg.connect(url,connect_timeout=6)
                break
            except psycopg.OperationalError:
                if delay==1.5:raise HTTPException(503,'Database waking up. Please retry.')
        with conn as c:
            yield lambda q,p=():c.execute(q.replace('?','%s'),p)

schema_ready=threading.Event()
schema_lock=threading.Lock()

@contextmanager
def db():
    if not schema_ready.is_set():
        with schema_lock:
            if not schema_ready.is_set():
                setup()
                schema_ready.set()
    with connection() as run:
        yield run

def setup():
    if not url and not local: return
    with connection() as run:
        run('CREATE TABLE IF NOT EXISTS accounts(uid TEXT PRIMARY KEY, password TEXT, revision INTEGER DEFAULT 0, payload TEXT)')
        run('CREATE TABLE IF NOT EXISTS recovery(uid TEXT PRIMARY KEY REFERENCES accounts(uid),digest TEXT NOT NULL)')
        run('CREATE TABLE IF NOT EXISTS snapshots(uid TEXT REFERENCES accounts(uid),rev INTEGER,saved BIGINT,reason TEXT,body BYTEA,PRIMARY KEY(uid,rev))')
        run('CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid TEXT REFERENCES accounts(uid), expiry BIGINT)')

from functools import lru_cache
@lru_cache(maxsize=1)
def samples():
    raw=Path('index.html').read_text().split('let rows=',1)[1]
    lines,stock=raw.split(', inventory=',1)
    sample=[json.loads(lines),json.loads(stock.split(']]',1)[0]+']]')]
    return sample,gzip.compress(json.dumps(sample).encode(),compresslevel=1)

@app.get('/ready')
def ready():
    headers={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}
    try:
        with db() as run:run('SELECT 1').fetchone()
        return JSONResponse({'ready':True},headers=headers)
    except Exception:return JSONResponse({'ready':False},503,headers=headers)

@app.get('/recovery.js')
def recovery():return FileResponse('recovery.js',media_type='application/javascript')

limits=defaultdict(list)
gate=threading.BoundedSemaphore(2)
@app.middleware('http')
async def guard(r,call):
    if r.method=='POST':
        if r.headers.get('x-commerce')!='1':return Response(status_code=403)
        length=r.headers.get('content-length')
        if length is not None and (not length.isdigit() or int(length)>6500000):
            return JSONResponse({'detail':'Upload too large. Use a file under 4 MB.'},413)
        key=(r.client.host,r.url.path if r.url.path in ('/sql','/login','/import') else 'other')
        now=time.time()
        limits[key]=[t for t in limits[key] if now-t<60]
        if len(limits[key])>=25:return JSONResponse({'detail':'Please wait a minute.'},429)
        limits[key].append(now)
    res=await call(r)
    res.headers.update({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',"Content-Security-Policy":"default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; object-src 'none'; base-uri 'none'"})
    return res
@app.get('/')
def home():return FileResponse('portal.html')
@app.get('/ui/{asset}')
def ui(asset:str):
    if asset not in ('portal.js','portal.css'):raise HTTPException(404)
    return FileResponse(asset)
@app.get('/healthz')
def health():return {'ok':True}
@app.get('/sample')
def demo():return Response(samples()[1],media_type='application/json',headers={'Content-Encoding':'gzip'})
def token(r):return hashlib.sha256(r.cookies.get('session','').encode()).hexdigest()
def user(r,required=True):
    if 'session' in r.cookies:
        with db() as run:
            row=run('SELECT uid FROM sessions WHERE token=? AND expiry>?',(token(r),int(time.time()))).fetchone()
            if row:return row[0]
    if required:raise HTTPException(401,'Sign in again')
@app.get('/me')
def me(r:Request):return dict(uid=user(r,False) if url or local else None,google=client,enabled=bool(url or local))
@app.post('/logout')
def logout(r:Request):
    with db() as run:run('DELETE FROM sessions WHERE token=?',(token(r),))
    res=JSONResponse({});res.delete_cookie('session');return res
@app.post('/login')
def login(data:dict):
    mode=data.get('mode')
    if mode=='google':
        if not client:raise HTTPException(400,'Google login unavailable')
        from google.oauth2 import id_token
        from google.auth.transport.requests import Request as Verify
        try:
            info=id_token.verify_oauth2_token(data['credential'],Verify(),client)
            if not info.get('email_verified'):raise ValueError()
            uid='google:'+info['sub']
        except Exception:raise HTTPException(401,'Google verification failed')
    else:
        uid=str(data.get('name','')).lower().strip()
        pw=str(data.get('password',''))
        if not re.fullmatch('[a-z0-9_.-]{3,36}',uid) or not 10<=len(pw)<=128:raise HTTPException(400,'Use a 3–36 character username and a 10–128 character password.')
    with db() as run:
        if mode=='google':run('INSERT INTO accounts(uid) VALUES(?) ON CONFLICT DO NOTHING',(uid,))
        else:
            old=run('SELECT password FROM accounts WHERE uid=?',(uid,)).fetchone()
            salt=old[0][:32] if old else secrets.token_hex(16)
            hashed=salt+hashlib.pbkdf2_hmac('sha256',pw.encode(),bytes.fromhex(salt),600000).hex()
            if mode=='register':
                if not run('INSERT INTO accounts(uid,password) VALUES(?,?) ON CONFLICT DO NOTHING RETURNING uid',(uid,hashed)).fetchone():raise HTTPException(409,'Choose another username')
            elif not old or not secrets.compare_digest(old[0],hashed):raise HTTPException(401,'Check username and password')
        key=secrets.token_urlsafe(32)
        run('DELETE FROM sessions WHERE expiry<=?',(int(time.time()),))
        run('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(key.encode()).hexdigest(),uid,int(time.time())+604800))
    res=JSONResponse({});res.set_cookie('session',key,604800,secure=not local,httponly=True,samesite='lax');return res

def dataset(r,uid=None):
    uid=uid or user(r)
    with db() as run:
        rev,body=run('SELECT revision,payload FROM accounts WHERE uid=?',(uid,)).fetchone()
    return dict(revision=rev,records=json.loads(body) if body else [[],[]])
@app.get('/data')
def get_data(r:Request):return dataset(r)
fields='order_id,customer_id,ordered,status,product,category,state,qty,revenue,profit,returned'
def parse(body,kind):
    stock=kind=='inventory'
    reader=csv.reader(io.StringIO(body.lstrip('\ufeff')),strict=True)
    expected=('product,warehouse,stock,reorder' if stock else fields).split(',')
    header=[re.sub('[ -]+','_',v.strip().lower()) for v in next(reader,[])]
    if sorted(header)!=sorted(expected):raise ValueError('Expected columns in any order: '+', '.join(expected))
    order=[header.index(x) for x in expected]
    rows=[];seen={};unique=set()
    for i,line in enumerate(reader,2):
        if not line:continue
        if len(line)!=len(order):raise ValueError(f'Row {i}: expected {len(order)} columns')
        row=[line[j].strip() for j in order]
        if not stock:row[3]=row[3].title()
        try:
            if i>50001 or len(row)!=(4 if stock else 11):raise ValueError()
            if any(not x.strip() or len(x)>100 or x!=x.strip() for x in row):raise ValueError()
            if any(row[j][0] in '=+-@' for j in ([0,1] if stock else [0,1,4,5,6])):raise ValueError()
            if stock:
                if tuple(row[:2]) in seen:raise ValueError()
                seen[tuple(row[:2])]=1
                row[2:]=map(int,row[2:])
                if not all(0<=x<=100000000 for x in row[2:]):raise ValueError()
            else:
                if date.fromisoformat(row[2]).isoformat()!=row[2] or row[3] not in ('Delivered','Cancelled','Pending'):raise ValueError()
                if seen.setdefault(row[0],row[1:4])!=row[1:4]:raise ValueError()
                row[7:]=[int(row[7]),float(row[8]),float(row[9]),int(row[10])]
                q,v,p,t=row[7:]
                if not (0<q<=1000000 and 0<=v<=1e10 and -1e10<=p<=v and t in (0,1)):raise ValueError()
                if (row[3]!='Delivered' or t) and (p or v or (t and row[3]!='Delivered')):raise ValueError()
        except Exception:
            msg='Use unique product and warehouse pairs and non-negative whole quantities.' if stock else 'Check IDs, date, status, positive quantity and amounts. Non-delivered or returned lines need zero net revenue and profit.'
            raise ValueError(f'Row {i}: {msg}')
        if tuple(row) in unique:raise ValueError(f'Row {i} duplicates an earlier line. Review it before importing.')
        unique.add(tuple(row))
        rows.append(row)
    if not rows:raise ValueError('Empty CSV')
    return rows
def persist(uid,revision,records,action):
    with db() as run:
        old=run('SELECT payload FROM accounts WHERE uid=? AND revision=?',(uid,revision)).fetchone()
        if not old or not run('UPDATE accounts SET payload=?,revision=revision+1 WHERE uid=? AND revision=? RETURNING revision',(json.dumps(records),uid,revision)).fetchone():
            raise HTTPException(409,'Another change was saved. Reload before continuing.')
        if old[0]:
            run('INSERT INTO snapshots(uid,rev,saved,reason,body) VALUES(?,?,?,?,?)',(uid,revision,int(time.time()),action,gzip.compress(old[0].encode(),1)))
        run('DELETE FROM snapshots WHERE uid=? AND rev<=?',(uid,revision-5))
    return {'ok':True}

@app.get('/history')
def versions(r:Request):
    uid=user(r)
    with db() as run:
        return run('SELECT rev,saved,reason FROM snapshots WHERE uid=? ORDER BY rev DESC',(uid,)).fetchall()

@app.post('/restore')
def restore(r:Request,data:dict):
    uid=user(r)
    with db() as run:
        row=run('SELECT body FROM snapshots WHERE uid=? AND rev=?',(uid,data.get('target'))).fetchone()
    if not row:raise HTTPException(404,'Snapshot unavailable')
    return persist(uid,data.get('revision'),json.loads(gzip.decompress(row[0])),'restore')

@app.post('/import')
def upload(r:Request,data:dict):
    uid=user(r)
    state=dataset(r,uid)
    kind=data.get('kind')
    mode=data.get('mode','append')
    if kind not in ('sales','inventory') or mode not in ('append','merge','replace'):raise HTTPException(400,'Unknown import option')
    if state['revision']!=data.get('revision'):raise HTTPException(409,'Workspace changed. Reload before importing.')
    try:
        raw=excel_csv(data['excel'],data.get('sheet',1)) if 'excel' in data else data.get('csv','')
        incoming=parse(raw,kind)
    except (ValueError,csv.Error) as e:raise HTTPException(400,str(e))
    slot=int(kind=='inventory')
    existing=state['records'][slot]
    def key(row):return (row[0],row[1]) if slot else row[0]
    keys=set(map(key,incoming))
    matched=[row for row in existing if key(row) in keys]
    if matched and mode=='append':
        raise HTTPException(409,f'{len(matched)} existing lines overlap. Use merge to replace matching orders or stock entries.')
    keep=[] if mode=='replace' else [row for row in existing if key(row) not in keys]
    combined=keep+incoming
    if len(combined)>50000:raise HTTPException(400,'Limit is 50,000 lines per dataset.')
    if not data.get('save'):
        return dict(count=len(incoming),removed=len(existing)-len(keep),total=len(combined),preview=incoming[:4])
    state['records'][slot]=combined
    return persist(uid,state['revision'],state['records'],mode+' '+kind)

def query(records,sql,offset=0):
    if type(offset)!=int or not 0<=offset<=100000:raise ValueError("Page out of range")
    if not re.match(r'(?i)\s*(select|with)\b',sql) or len(sql)>5000:raise ValueError('Use one SELECT or WITH query')
    with closing(sqlite3.connect(':memory:')) as c:
        c.execute('CREATE TABLE sales('+fields+')')
        c.executemany('INSERT INTO sales VALUES(?,?,?,?,?,?,?,?,?,?,?)',records[0])
        c.execute('CREATE TABLE inventory(product,warehouse,stock,reorder)')
        c.executemany('INSERT INTO inventory VALUES(?,?,?,?)',records[1])
        c.execute('CREATE VIEW orders AS SELECT DISTINCT order_id,customer_id,ordered,status FROM sales')
        c.execute('PRAGMA query_only=ON')
        c.execute('PRAGMA temp_store=MEMORY')
        c.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,20000)
        c.setlimit(sqlite3.SQLITE_LIMIT_COLUMN,30)
        c.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH,40)
        allowed='sum count avg min max round abs coalesce nullif substr strftime date lower upper length row_number rank dense_rank lag lead'.split()
        def auth(op,a,b,*args):
            ok=op==sqlite3.SQLITE_SELECT or (op==sqlite3.SQLITE_READ and a in ('sales','inventory','orders')) or (op==sqlite3.SQLITE_FUNCTION and b in allowed)
            return sqlite3.SQLITE_OK if ok else sqlite3.SQLITE_DENY
        c.set_authorizer(auth)
        end=time.monotonic()+2
        c.set_progress_handler(lambda:int(time.monotonic()>end),1000)
        cur=c.execute(sql)
        rows=[]
        size=0
        for index,row in enumerate(cur):
            if index<offset:continue
            if any(isinstance(x,bytes) for x in row):raise ValueError('Binary values are not supported')
            size+=sum(len(str(x)) for x in row)
            if size>1000000:raise ValueError('Select fewer or smaller fields')
            rows.append(row)
            if len(rows)>500:break
        return dict(columns=[d[0] for d in cur.description],rows=rows[:500],more=len(rows)>500)
@app.post('/sql')
def sql(r:Request,data:dict):
    if not gate.acquire(False):raise HTTPException(429,'Busy, retry shortly')
    try:
        records=samples()[0] if data.get('demo') else dataset(r)['records']
        return JSONResponse(query(records,str(data.get('sql','')),data.get('offset',0)))
    except (sqlite3.Error,ValueError) as e:raise HTTPException(400,str(e))
    finally:gate.release()

excel_gate=threading.BoundedSemaphore(1)
def excel_csv(encoded,sheet_number=1):
    from base64 import b64decode
    from zipfile import ZipFile
    from openpyxl import load_workbook
    from datetime import datetime
    if not excel_gate.acquire(False):raise HTTPException(429,'Another workbook is being checked. Try again.')
    try:
        buf=io.BytesIO(b64decode(encoded,validate=True))
        with ZipFile(buf) as z:
            if len(z.infolist())>500 or sum(i.file_size for i in z.infolist())>24000000:
                raise ValueError('Workbook too large')
        buf.seek(0)
        wb=load_workbook(buf,read_only=True,data_only=False,keep_links=False)
        with closing(wb):
            if type(sheet_number)!=int or not 1<=sheet_number<=len(wb.worksheets):raise ValueError()
            sheet=wb.worksheets[sheet_number-1]
            if (sheet.max_column or 0)>32 or (sheet.max_row or 0)>50001:raise ValueError()
            output=io.StringIO()
            writer=csv.writer(output)
            for i,row in enumerate(sheet.iter_rows()):
                if i>50000 or len(row)>32:raise ValueError()
                values=[]
                for cell in row:
                    if cell.data_type in ('f','e'):raise ValueError()
                    x=cell.value
                    if isinstance(x,datetime):x=x.date()
                    if len(str(x))>100:raise ValueError()
                    values.append(x)
                while values and values[-1] is None:values.pop()
                writer.writerow(values)
                if output.tell()>5000000:raise ValueError()
            return output.getvalue()
    except Exception:
        raise HTTPException(400,'Use a smaller .xlsx with plain values, no formulas or errors, on the selected sheet.')
    finally:excel_gate.release()


@app.post('/recovery-key')
def issue_key(r:Request,data:dict):
    uid=user(r)
    if uid.startswith('google:'):raise HTTPException(400,'Use Google account recovery')
    with db() as run:
        stored=run('SELECT password FROM accounts WHERE uid=?',(uid,)).fetchone()[0]
        supplied=str(data.get('password',''))[:129]
        actual=stored[:32]+hashlib.pbkdf2_hmac('sha256',supplied.encode(),bytes.fromhex(stored[:32]),600000).hex()
        if not secrets.compare_digest(stored,actual):raise HTTPException(401,'Check current password')
        code=secrets.token_urlsafe(32)
        run('INSERT INTO recovery(uid,digest) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET digest=excluded.digest',(uid,hashlib.sha256(code.encode()).hexdigest()))
    return {'key':code}

@app.post('/recover')
def recover(data:dict):
    uid=str(data.get('name','')).strip().lower()
    password=str(data.get('password',''))
    if not 10<=len(password)<=128:raise HTTPException(400,'Choose a 10–128 character password')
    digest=hashlib.sha256(str(data.get('key','')).strip().encode()).hexdigest()
    with db() as run:
        if not run('DELETE FROM recovery WHERE uid=? AND digest=? RETURNING uid',(uid,digest)).fetchone():
            raise HTTPException(400,'Check your username and unused recovery key')
        salt=secrets.token_hex(16)
        hashed=salt+hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),600000).hex()
        run('UPDATE accounts SET password=? WHERE uid=?',(hashed,uid))
        run('DELETE FROM sessions WHERE uid=?',(uid,))
    return {'ok':True}


class LimitBody:
    # Bound the actual stream, including requests without Content-Length.
    def __init__(self,app):
        self.app=app

    async def __call__(self,scope,receive,send):
        if scope['type']!='http' or scope['method']!='POST':
            return await self.app(scope,receive,send)
        body=bytearray()
        while True:
            msg=await receive()
            if msg['type']=='http.disconnect':return
            part=msg.get('body',b'')
            if len(body)+len(part)>6500000:
                return await JSONResponse({'detail':'Upload too large. Use a file under 4 MB.'},413)(scope,receive,send)
            body.extend(part)
            if not msg.get('more_body'):break
        async def replay():
            nonlocal body
            if body is None:return await receive()
            raw=bytes(body)
            body=None
            return {'type':'http.request','body':raw,'more_body':False}
        await self.app(scope,replay,send)

app.add_middleware(LimitBody)
