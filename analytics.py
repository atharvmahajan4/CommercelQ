BASE=' FROM sales WHERE ordered BETWEEN %s AND %s '
QUERIES={
'Executive KPIs':'SELECT COALESCE(SUM(revenue),0) revenue,COALESCE(SUM(profit),0) profit,COUNT(DISTINCT order_id) orders,COUNT(DISTINCT customer_id) customers'+BASE,
'Monthly sales':"SELECT LEFT(CAST(ordered AS CHAR),7) month,SUM(revenue) revenue,SUM(profit) profit"+BASE+' GROUP BY month ORDER BY month',
'Customer lifetime value':'SELECT customer_id,SUM(revenue) revenue,COUNT(DISTINCT order_id) orders'+BASE+' GROUP BY customer_id ORDER BY revenue DESC LIMIT 100',
'Customer segments':"WITH c AS (SELECT customer_id,COUNT(DISTINCT order_id) n,SUM(revenue) value"+BASE+" GROUP BY customer_id) SELECT CASE WHEN n>=5 THEN 'Loyal' WHEN n>=2 THEN 'Repeat' ELSE 'New / one-time' END segment,COUNT(*) customers,SUM(value) revenue FROM c GROUP BY segment",
'Product ranking':'SELECT product,SUM(revenue) revenue,SUM(qty*(1-returned)) units,DENSE_RANK() OVER(ORDER BY SUM(revenue) DESC) ranking'+BASE+' GROUP BY product ORDER BY ranking LIMIT 20',
'Geographic sales':'SELECT state,city,SUM(revenue) revenue,COUNT(DISTINCT order_id) orders'+BASE+' GROUP BY state,city ORDER BY revenue DESC',
'Return analysis':'SELECT category,SUM(returned) returns,COUNT(*) items,ROUND(100*AVG(returned),2) return_pct'+BASE+' GROUP BY category ORDER BY return_pct DESC',
'Growth':"WITH m AS (SELECT LEFT(CAST(ordered AS CHAR),7) month,SUM(revenue) revenue"+BASE+" GROUP BY month), l AS (SELECT *,LAG(revenue) OVER(ORDER BY month) previous FROM m) SELECT *,ROUND(100*(revenue-previous)/NULLIF(previous,0),2) growth_pct FROM l",
'Inventory alerts':'SELECT p.name product,w.name warehouse,i.stock,i.reorder_level FROM inventory i JOIN products p ON p.id=i.product_id JOIN warehouses w ON w.id=i.warehouse_id WHERE i.stock<i.reorder_level ORDER BY i.stock',
'Order status':'SELECT status,COUNT(*) orders FROM orders WHERE ordered BETWEEN %s AND %s GROUP BY status',
'RFM analysis':'WITH r AS (SELECT customer_id,DATEDIFF(MAX(MAX(ordered)) OVER(),MAX(ordered)) recency,COUNT(DISTINCT order_id) frequency,SUM(revenue) monetary'+BASE+' GROUP BY customer_id) SELECT *,NTILE(5) OVER(ORDER BY recency DESC) r_score,NTILE(5) OVER(ORDER BY frequency) f_score,NTILE(5) OVER(ORDER BY monetary) m_score FROM r ORDER BY monetary DESC LIMIT 100'
}
for dim in ['category','product','state','city','customer_id']:
    for label,expr in [('Revenue','SUM(revenue)'),('Profit','SUM(profit)'),('Orders','COUNT(DISTINCT order_id)'),('Units','SUM(qty*(1-returned))'),('Return rate','100*AVG(returned)'),('Average order value','SUM(revenue)/NULLIF(COUNT(DISTINCT order_id),0)'),('Margin','100*SUM(profit)/NULLIF(SUM(revenue),0)'),('Customers','COUNT(DISTINCT customer_id)'),('Gross sales','SUM(gross)'),('Refund value','SUM(gross-revenue)')]:
        QUERIES[f'{label} by {dim}']=f'SELECT {dim}, {expr} metric'+BASE+f' GROUP BY {dim} ORDER BY metric DESC LIMIT 100'
