# AUTO PARTS API (Neon)

Бул backend фронтендден өзүнчө процесс болуп, Neon PostgreSQL маалымат базасына туташат.

## Иштетүү

1. Neon долбоорун түзүп, pooled connection string алыңыз.
2. `backend/api/.env.example` файлын `backend/api/.env` деп көчүрүп, `DATABASE_URL` маанисин Neon connection string менен толтуруңуз.
3. Биринчи терминалда `npm run dev:frontend` иштетип, frontend'ди ачыңыз.
4. Экинчи терминалда `npm run dev:api` иштетип, өзүнчө API серверин ачыңыз.

Frontend: `http://localhost:5173`  ·  API: `http://localhost:8000`

Биринчи жолу backend иштегенде `categories`, `brands`, `products`, `orders`, `reviews` таблицалары автоматтык түзүлөт. Схема `schema.sql` файлында да бар. API `/health` жолунда абалын көрсөтөт. Connection string сервердеги `backend/api/.env` ичинде гана сакталат; Vite `VITE_` өзгөрмөсүнө салбаңыз.

Каталог жана заказ API: `/api/products/`, `/api/categories/`, `/api/brands/`, `/api/orders/`, `/api/reviews/`. Каталогду түзөтүү/кошуу үчүн `ADMIN_API_KEY` орнотулганда сервердик ишенимдүү кардар `Authorization: Bearer ...` header жөнөтүшү керек.

Deploy кылганда backend өзүнчө Node кызматы болуп иштесин; frontend build үчүн `VITE_API_URL` маанисин APIнин HTTPS URL'ине коюңуз. Frontend доменин backend'деги `ALLOWED_ORIGINS` тизмесине киргизиңиз.
