import os
import mysql.connector
import pandas as pd

def connect():
    return mysql.connector.connect(host=os.getenv('DB_HOST','localhost'),port=int(os.getenv('DB_PORT','3306')),user=os.getenv('DB_USER','commerce'),password=os.getenv('DB_PASSWORD','commerce_local'),database=os.getenv('DB_NAME','commerceiq'))

def query(sql, params=()):
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute(sql,params)
            return pd.DataFrame(cur.fetchall(),columns=cur.column_names)
