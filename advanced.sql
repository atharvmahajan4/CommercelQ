DROP PROCEDURE IF EXISTS reorder_report;
DELIMITER //
CREATE PROCEDURE reorder_report(IN threshold_qty INT)
BEGIN
 SELECT p.name,w.name warehouse,i.stock FROM inventory i JOIN products p ON p.id=i.product_id JOIN warehouses w ON w.id=i.warehouse_id WHERE i.stock < GREATEST(i.reorder_level,threshold_qty);
END//
DROP TRIGGER IF EXISTS validate_return//
CREATE TRIGGER validate_return BEFORE INSERT ON returns FOR EACH ROW
BEGIN
 IF NOT EXISTS(SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.id=NEW.item_id AND o.status='Delivered' AND NEW.returned>=o.ordered) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Return requires delivered order and valid date';
 END IF;
END//
DELIMITER ;
