import random
from datetime import date,timedelta
from decimal import Decimal

def generate(n=30000):
    r=random.Random(42)
    cities=[('Chandigarh','Chandigarh'),('Delhi','Delhi'),('Mumbai','Maharashtra'),('Pune','Maharashtra'),('Jaipur','Rajasthan'),('Bengaluru','Karnataka'),('Amritsar','Punjab'),('Lucknow','Uttar Pradesh')]
    cats=['Electronics','Fashion','Home','Beauty','Sports','Books']
    names=[['Headphones','Keyboard','Charger','Speaker'],['Hoodie','Jeans','Shirt','Sneakers'],['Lamp','Chair','Bedding','Cookware'],['Shampoo','Cleanser','Sunscreen','Moisturizer'],['Yoga Mat','Dumbbell','Football','Bottle'],['Novel','Textbook','Journal','Biography']]
    data={k:[] for k in ['customers','categories','suppliers','products','warehouses','inventory','orders','order_items','payments','returns','reviews','shipments']}
    data['categories']=list(enumerate(cats,1)); data['suppliers']=[(i,f'Supplier {i:02}') for i in range(1,13)]; data['warehouses']=[(1,'North'),(2,'West'),(3,'South')]
    for i in range(1,5001):
        city,state=r.choice(cities); data['customers'].append((i,f'Customer {i:05}',city,state,date(2023,1,1)+timedelta(days=r.randrange(365))))
    for i in range(1,241):
        cat=(i-1)%6; price=r.randrange(199,9999); cost=int(price*r.uniform(.45,.78)); data['products'].append((i,cat+1,r.randint(1,12),f'{names[cat][((i-1)//6)%4]} {i:03}',price,cost))
        for w in range(1,4): data['inventory'].append((i,w,r.randrange(250),25))
    for i in range(1,n+1):
        day=date(2024,1,1)+timedelta(days=r.randrange(1065)); status=r.choices(['Delivered','Cancelled','Pending'],[90,7,3])[0]; customer=r.randint(1,5000); data['orders'].append((i,customer,day,status)); total=Decimal(0)
        for _ in range(r.randint(1,4)):
            p=r.choice(data['products']); qty=r.randint(1,3); discount=r.choice([0,0,5,10,15,20]); j=len(data['order_items'])+1; data['order_items'].append((j,i,p[0],qty,p[4],p[5],discount)); total+=Decimal(qty*p[4]*(100-discount))/100
            if status=='Delivered':
                if r.random()<.07: data['returns'].append((len(data['returns'])+1,j,day+timedelta(days=r.randint(7,20)),r.choice(['Damaged','Wrong size','Changed mind'])))
                if r.random()<.3: data['reviews'].append((len(data['reviews'])+1,j,r.choices([1,2,3,4,5],[3,5,12,35,45])[0]))
        if status=='Delivered':
            data['payments'].append((i,i,r.choice(['UPI','Card','COD','Wallet']),total)); data['shipments'].append((i,i,r.randint(1,3),day+timedelta(days=r.randint(1,7))))
    return data

def main():
    from db import connect
    data=generate()
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT COUNT(*) FROM orders')
            if cur.fetchone()[0]: print('Database already seeded'); return
            for table,rows in data.items():
                if rows:
                    sql=f'INSERT INTO {table} VALUES ({",".join(["%s"]*len(rows[0]))})'
                    for start in range(0,len(rows),2000): cur.executemany(sql,rows[start:start+2000])
            conn.commit()
    print({k:len(v) for k,v in data.items()})
if __name__=='__main__': main()
