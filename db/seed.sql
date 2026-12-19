SET search_path TO shop;

-- Начальные данные образуют единый набор. При повторном запуске не восстанавливаем
-- удалённые позиции корзины и не меняем текущие остатки.
DO $$
BEGIN
    IF EXISTS (SELECT FROM accounts) OR EXISTS (SELECT FROM categories) THEN
        RETURN;
    END IF;
    INSERT INTO accounts (id,email,password_hash,full_name,role,email_confirmed,phone) VALUES
    ('44444444-4444-4444-8444-444444444401','admin@shop.example',
     '$2b$10$F3UYk58di2m82xym4oOBBeC15WFbplvgL62v87l3dZzUKf3NH/tRm','Мария Соколова','ADMIN',true,NULL),
    ('44444444-4444-4444-8444-444444444402','operator@shop.example',
     '$2b$10$EDLRV1s0qu4Od./rfPpCsu572cz/SRos4z97P.QWSSmhON737F/0.','Анна Орлова','OPERATOR',true,NULL),
    ('44444444-4444-4444-8444-444444444403','buyer@shop.example',
     '$2b$10$mVNhOCHpYzeYPpRZ8xn4YOULYr3zyfphHhmboN8Iha9ocaIx0QmJK','Иван Петров','USER',true,'+375291234567'),
    ('44444444-4444-4444-8444-444444444404','buyer2@shop.example',
     '$2b$10$mVNhOCHpYzeYPpRZ8xn4YOULYr3zyfphHhmboN8Iha9ocaIx0QmJK','Елена Смирнова','USER',true,NULL);

    INSERT INTO categories (name) VALUES ('Футболки'),('Брюки');
    INSERT INTO products (name,category_id,price_minor) VALUES ('Футболка',1,4990),('Брюки',2,8900);
    INSERT INTO product_sizes (product_id,size,stock) VALUES (1,'M',6),(1,'L',5),(2,'L',3);
    INSERT INTO carts (account_id) VALUES
        ('44444444-4444-4444-8444-444444444403'),('44444444-4444-4444-8444-444444444404');
    INSERT INTO cart_items (cart_id,product_size_id,quantity) VALUES (2,2,1),(2,3,1);
    INSERT INTO orders (account_id,total_minor,created_at)
        VALUES ('44444444-4444-4444-8444-444444444403',18880,'2026-11-25 08:00:00+00');
    INSERT INTO order_items (order_id,product_size_id,product_name,size,unit_price_minor,quantity)
        VALUES (1,1,'Футболка','M',4990,2),(1,3,'Брюки','L',8900,1);
END $$;
