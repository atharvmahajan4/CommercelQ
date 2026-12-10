import os,re
from db import connect
from seed import main
main()
# Provision a separate SELECT-only account; never use the writer in the HTTP API.
import mysql.connector
password=os.environ['READ_PASSWORD']
with mysql.connector.connect(host=os.getenv('DB_HOST','db'),user='root',password=os.environ['MYSQL_ROOT_PASSWORD'],database='commerceiq') as conn:
    with conn.cursor() as cur:
        cur.execute("CREATE USER IF NOT EXISTS 'commerce_reader'@'%' IDENTIFIED BY %s",(password,))
        cur.execute("ALTER USER 'commerce_reader'@'%' IDENTIFIED BY %s",(password,))
        cur.execute("GRANT SELECT ON commerceiq.* TO 'commerce_reader'@'%'")
