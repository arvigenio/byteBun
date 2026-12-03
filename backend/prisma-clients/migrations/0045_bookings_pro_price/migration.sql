-- Bookings Pro goes from $10 to $15 a month ($150 a year, 2 months free).
-- Payments already submitted keep the amount they were quoted.
UPDATE "billing"."plans" SET "price_monthly_cents" = 1500, "price_yearly_cents" = 15000 WHERE "code" = 'bookings';
