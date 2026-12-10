import os, re, time, json, decimal, datetime
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from analytics import QUERIES

TABLES = 'customers categories suppliers products warehouses inventory orders order_items payments returns reviews shipments sales'.split()

def validate(sql):
    sql=sql.strip().removesuffix(';').strip()
    if len(sql)>12000 or not re.match(r'^(SELECT|WITH)\b',sql,re.I):
        raise ValueError('Only single SELECT or WITH queries are supported.')
    if re.search(r';|/\*|--|#|@|\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|REPLACE|GRANT|REVOKE|CALL|SET|INTO|OUTFILE|DUMPFILE|LOAD_FILE|SLEEP|BENCHMARK|GET_LOCK|RELEASE_LOCK|FOR\s+UPDATE|LOCK|PROCEDURE|INFORMATION_SCHEMA|PERFORMANCE_SCHEMA|SYS|MYSQL)\b',sql,re.I):
        raise ValueError('This read-only workspace does not allow that SQL token.')
    return sql

def connect():
    import mysql.connector
    return mysql.connector.connect(host=os.getenv('DB_HOST','db'),port=int(os.getenv('DB_PORT','3306')),user=os.getenv('READ_USER','commerce_reader'),password=os.environ['READ_PASSWORD'],database=os.getenv('DB_NAME','commerceiq'),consume_results=True,connection_timeout=8,read_timeout=20,write_timeout=10)

def execute(sql, params=(), cap=500):
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute('SET SESSION MAX_EXECUTION_TIME=5000')
            cur.execute('SET SESSION TRANSACTION READ ONLY')
            cur.execute('START TRANSACTION READ ONLY')
            start=time.perf_counter(); cur.execute(sql,params)
            cols=list(cur.column_names); rows=cur.fetchmany(cap+1)
            return {'columns':cols,'rows':rows[:cap],'truncated':len(rows)>cap,'elapsed_ms':round((time.perf_counter()-start)*1000,1)}

def encode(v):
    if isinstance(v,decimal.Decimal): return float(v)
    if isinstance(v,(datetime.date,datetime.datetime)): return v.isoformat()
    if isinstance(v,bytes): return v.decode('utf-8','replace')
    return str(v)

class Handler(BaseHTTPRequestHandler):
    def send_json(self,data,status=200):
        b=json.dumps(data,default=encode).encode(); self.send_response(status); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        try:
            if self.path=='/':
                b=Path(__file__).with_name('index.html').read_bytes(); self.send_response(200); self.send_header('Content-Type','text/html; charset=utf-8'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
            elif self.path=='/api/health':
                self.send_json({'connected':True,'version':execute('SELECT VERSION()')['rows'][0][0]})
            elif self.path=='/api/tables':
                self.send_json({'tables':TABLES})
            elif self.path=='/api/dashboard':
                rows=execute('''SELECT o.id,o.customer_id,o.ordered,o.status,p.name,k.name,c.state,i.qty,CASE WHEN o.status='Delivered' AND r.id IS NULL THEN ROUND(i.qty*i.price*(1-i.discount/100),2) ELSE 0 END,CASE WHEN o.status='Delivered' AND r.id IS NULL THEN ROUND(i.qty*i.price*(1-i.discount/100),2)-i.qty*i.cost ELSE 0 END,IF(r.id IS NULL,0,1) FROM orders o JOIN customers c ON c.id=o.customer_id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id JOIN categories k ON k.id=p.category_id LEFT JOIN returns r ON r.item_id=i.id ORDER BY i.id''',cap=250000)
                inv=execute('SELECT p.name,w.name,i.stock,i.reorder_level FROM inventory i JOIN products p ON p.id=i.product_id JOIN warehouses w ON w.id=i.warehouse_id',cap=10000)
                if rows['truncated'] or inv['truncated']: raise ValueError('Dataset exceeds dashboard limit.')
                self.send_json({'rows':rows['rows'],'inventory':inv['rows']})
            else: self.send_json({'error':'Not found'},404)
        except Exception as e:
            self.log_error('%s',type(e).__name__); self.send_json({'error':'Database unavailable or request failed.'},503)
    def do_POST(self):
        if self.path!='/api/query': return self.send_json({'error':'Not found'},404)
        if self.headers.get('Content-Type','').split(';')[0]!='application/json': return self.send_json({'error':'JSON required'},415)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=20000: raise ValueError('Request too large.')
            body=json.loads(self.rfile.read(n)); sql=validate(body['sql']); self.send_json(execute(sql))
        except (ValueError,KeyError,TypeError) as e: self.send_json({'error':str(e)},400)
        except Exception as e:
            msg=getattr(e,'msg',None); self.send_json({'error':str(msg)[:500] if msg else 'Query failed or database unavailable.'},400)

if __name__=='__main__': ThreadingHTTPServer(('0.0.0.0',int(os.getenv('PORT','8080'))),Handler).serve_forever()
